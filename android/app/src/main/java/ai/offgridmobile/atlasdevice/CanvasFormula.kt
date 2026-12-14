package ai.offgridmobile.atlasdevice

import java.math.BigDecimal
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.floor

/**
 * The phone's half of the canvas widget's formula language. The app works out every part of a formula that does not change between
 * refreshes and leaves the rest in a live marker, \u0001x:formula\u0002, written in the same language (src/widgets/canvas/formula.ts).
 * This file reads those formulas back and works them out at each redraw, with the same rules as the app: = compares any case,
 * ~= is a case-blind pattern match, + adds only two numbers and otherwise joins text, & and | give 1 or 0.
 * Plain Kotlin with no Android parts, so it can be tested on its own; the phone's state comes in through [Phone].
 */
class FormulaError(message: String) : Exception(message)

object CanvasFormula {
    /** The phone's own readings (bi, si, rm, nc, mi, ni) for a name and its arguments. */
    fun interface Phone { fun read(name: String, args: List<Any>): Any }

    class Ctx(val now: Date, val globals: Map<String, String>, val phone: Phone)

    sealed class Node {
        data class Lit(val v: Any) : Node()
        data class Call(val name: String, val args: List<Node>) : Node()
        data class Bin(val op: String, val a: Node, val b: Node) : Node()
        data class Neg(val a: Node) : Node()
    }

    private sealed class Tok {
        data class Num(val v: Double) : Tok()
        data class Str(val v: String) : Tok()
        data class Id(val v: String) : Tok()
        data class Op(val v: String) : Tok()
    }

    private val OPS = listOf("<=", ">=", "==", "!=", "~=", "&", "|", "<", ">", "=", "+", "-", "*", "/", "%", "(", ")", ",")
    private val COMPARISONS = listOf("<=", ">=", "==", "!=", "~=", "<", ">", "=")
    private val SPACE = Regex("^\\s+")
    private val HEX_TOKEN = Regex("^#[0-9A-Fa-f]{3,8}\\b")
    private val NUMBER = Regex("^\\d+(\\.\\d+)?")
    private val WORD = Regex("^[A-Za-z_][A-Za-z0-9_.:']*")

    /** Live names the phone reads itself; df, tf and gv are worked out here. */
    val PHONE_NAMES = setOf("bi", "si", "rm", "nc", "mi", "ni")
    val NAMES = setOf(
        "if", "round", "floor", "ceil", "abs", "sqrt", "pow", "min", "max", "num", "fix", "up", "low", "cap", "len", "trim", "cut", "nl", "str",
        "dur", "mu", "tc", "ce", "rgb", "hsv", "cm", "df", "tf", "gv",
    ) + PHONE_NAMES

    private fun tokenize(src: String): List<Tok> {
        val out = ArrayList<Tok>()
        var i = 0
        while (i < src.length) {
            val rest = src.substring(i)
            val space = SPACE.find(rest)
            val hex = HEX_TOKEN.find(rest)
            val num = NUMBER.find(rest)
            val word = WORD.find(rest)
            when {
                space != null -> i += space.value.length
                hex != null -> { out.add(Tok.Str(hex.value)); i += hex.value.length }
                num != null -> { out.add(Tok.Num(num.value.toDouble())); i += num.value.length }
                word != null -> { out.add(Tok.Id(word.value)); i += word.value.length }
                src[i] == '"' || src[i] == '\'' -> i = readString(src, i, out)
                else -> {
                    val op = OPS.firstOrNull { rest.startsWith(it) } ?: throw FormulaError("\"${src[i]}\" is not understood")
                    out.add(Tok.Op(op)); i += op.length
                }
            }
        }
        return out
    }

    private fun readString(src: String, start: Int, out: MutableList<Tok>): Int {
        val quote = src[start]
        val sb = StringBuilder()
        var i = start + 1
        while (i < src.length && src[i] != quote) {
            if (src[i] == '\\' && i + 1 < src.length) { sb.append(if (src[i + 1] == 'n') '\n' else src[i + 1]); i += 2; continue }
            sb.append(src[i]); i += 1
        }
        if (i >= src.length) throw FormulaError("a quote is not closed")
        out.add(Tok.Str(sb.toString()))
        return i + 1
    }

    private class Parser(val toks: List<Tok>) {
        var i = 0
        fun run(): Node {
            if (toks.isEmpty()) return Node.Lit("")
            val n = or()
            if (i < toks.size) throw FormulaError("unexpected text after the formula")
            return n
        }
        fun isOp(ops: List<String>, at: Int = i): String? = (toks.getOrNull(at) as? Tok.Op)?.v?.takeIf { it in ops }
        fun expect(op: String) { if (isOp(listOf(op)) == null) throw FormulaError("expected \"$op\""); i += 1 }
        fun chain(ops: List<String>, next: () -> Node): Node {
            var n = next()
            while (true) { val op = isOp(ops) ?: break; i += 1; n = Node.Bin(op, n, next()) }
            return n
        }
        fun or(): Node = chain(listOf("|")) { and() }
        fun and(): Node = chain(listOf("&")) { chain(COMPARISONS) { chain(listOf("+", "-")) { chain(listOf("*", "/", "%")) { unary() } } } }
        fun unary(): Node { if (isOp(listOf("-")) != null) { i += 1; return Node.Neg(unary()) }; return primary() }
        fun primary(): Node {
            val t = toks.getOrNull(i) ?: throw FormulaError("the formula ends too early")
            i += 1
            return when (t) {
                is Tok.Num -> Node.Lit(t.v)
                is Tok.Str -> Node.Lit(t.v)
                is Tok.Op -> if (t.v == "(") { val n = or(); expect(")"); n } else throw FormulaError("\"${t.v}\" is out of place")
                is Tok.Id -> if (isOp(listOf("(")) != null) call(t.v) else Node.Lit(t.v)
            }
        }
        fun call(name: String): Node {
            expect("(")
            val args = ArrayList<Node>()
            if (isOp(listOf(")")) == null) {
                args.add(argument())
                while (isOp(listOf(",")) != null) { i += 1; args.add(argument()) }
            }
            expect(")")
            return Node.Call(name.lowercase(Locale.ROOT), args)
        }
        fun argument(): Node {
            val words = ArrayList<String>()
            var j = i
            while (toks.getOrNull(j) is Tok.Id && isOp(listOf("("), j + 1) == null) { words.add((toks[j] as Tok.Id).v); j += 1 }
            if (words.size > 1 && (j >= toks.size || isOp(listOf(",", ")"), j) != null)) { i = j; return Node.Lit(words.joinToString(" ")) }
            return or()
        }
    }

    private val parsed = object : LinkedHashMap<String, Node>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Node>?) = size > 200
    }

    fun parse(src: String): Node = synchronized(parsed) { parsed.getOrPut(src) { Parser(tokenize(src)).run() } }

    // Values: a Double or a String.

    fun fmt(n: Double): String {
        if (!n.isFinite()) return "0"
        if (n == floor(n) && abs(n) < 1e15) return n.toLong().toString()
        val r = floor(n * 100 + 0.5) / 100
        if (r == floor(r) && abs(r) < 1e15) return r.toLong().toString()
        return BigDecimal.valueOf(r).stripTrailingZeros().toPlainString()
    }

    fun text(v: Any?): String = when (v) { null -> ""; is Double -> fmt(v); else -> v.toString() }

    fun num(v: Any?): Double = when (v) {
        is Double -> v
        null -> 0.0
        else -> {
            val s = v.toString().trim()
            if (s.isEmpty()) 0.0 else s.toDoubleOrNull()?.takeIf { it.isFinite() } ?: throw FormulaError("\"$s\" is not a number")
        }
    }

    fun truthy(v: Any?): Boolean = when (v) {
        is Double -> v != 0.0
        null -> false
        else -> v.toString().let { it != "" && it != "0" && !it.equals("false", ignoreCase = true) }
    }

    private fun numeric(v: Any): Boolean = v is Double || v.toString().trim().let { it.isNotEmpty() && it.toDoubleOrNull()?.isFinite() == true }

    private fun regex(pattern: String): Regex {
        if (pattern.length > 200) throw FormulaError("a pattern may be up to 200 characters")
        return runCatching { Regex(pattern, RegexOption.IGNORE_CASE) }.getOrElse { throw FormulaError("\"$pattern\" is not a valid pattern") }
    }

    private fun compare(op: String, a: Any, b: Any): Double {
        if (op == "~=") return if (regex(text(b)).containsMatchIn(text(a))) 1.0 else 0.0
        val c = if (numeric(a) && numeric(b)) num(a).compareTo(num(b)) else text(a).lowercase(Locale.ROOT).compareTo(text(b).lowercase(Locale.ROOT))
        val yes = when (op) { "<" -> c < 0; ">" -> c > 0; "<=" -> c <= 0; ">=" -> c >= 0; "=", "==" -> c == 0; "!=" -> c != 0; else -> false }
        return if (yes) 1.0 else 0.0
    }

    private fun binary(op: String, a: Any, b: Any): Any = when (op) {
        "&" -> if (truthy(a) && truthy(b)) 1.0 else 0.0
        "|" -> if (truthy(a) || truthy(b)) 1.0 else 0.0
        "+" -> if (a is Double && b is Double) a + b else text(a) + text(b)
        "-" -> num(a) - num(b)
        "*" -> num(a) * num(b)
        "/", "%" -> {
            val y = num(b)
            if (y == 0.0) throw FormulaError("division by zero")
            if (op == "/") num(a) / y else num(a) % y
        }
        else -> compare(op, a, b)
    }

    fun eval(n: Node, ctx: Ctx): Any = when (n) {
        is Node.Lit -> n.v
        is Node.Neg -> -num(eval(n.a, ctx))
        is Node.Bin -> binary(n.op, eval(n.a, ctx), eval(n.b, ctx))
        is Node.Call -> if (n.name == "if") {
            if (n.args.size < 2) throw FormulaError("if needs 2 values")
            if (truthy(eval(n.args[0], ctx))) eval(n.args[1], ctx) else n.args.getOrNull(2)?.let { eval(it, ctx) } ?: ""
        } else call(n.name, n.args.map { eval(it, ctx) }, ctx)
    }

    fun evaluate(src: String, ctx: Ctx): Any = eval(parse(src), ctx)

    private val LIVE = Regex("\u0001x:([^\u0001\u0002]*)\u0002")
    private val OLD = Regex("\u0001([a-wyz][a-z]*):([^\u0001\u0002|]*)((?:\\|[a-z]+)*)\u0002")

    /** Fills every live marker in a text. Markers from designs saved before formulas moved to the phone still work. */
    fun fill(textIn: String, ctx: Ctx): String {
        if (!textIn.contains('\u0001')) return textIn
        val first = LIVE.replace(textIn) { m -> runCatching { text(evaluate(m.groupValues[1], ctx)) }.getOrDefault("[error]") }
        return OLD.replace(first) { m ->
            val (kind, arg, mods) = m.destructured
            var v = runCatching { text(call(kind, listOf(arg), ctx)) }.getOrDefault("")
            for (mod in mods.split('|').filter { it.isNotEmpty() }) v = changeCase(v, mod)
            v
        }
    }

    fun changeCase(s: String, mode: String): String = when (mode) {
        "up" -> s.uppercase(Locale.getDefault())
        "low" -> s.lowercase(Locale.getDefault())
        "cap" -> Regex("(^|\\s)(\\S)").replace(s) { it.groupValues[1] + it.groupValues[2].uppercase(Locale.getDefault()) }
        else -> s
    }

    fun call(name: String, a: List<Any>, ctx: Ctx): Any {
        if (name in PHONE_NAMES) return ctx.phone.read(name, a)
        return when (name) {
            "df" -> CanvasTime.format(text(a.getOrNull(0)).ifEmpty { "HH:mm" }, if (a.size < 2 || a[1] == "") ctx.now.time else CanvasTime.moment(a[1], ctx.now))
            "tf" -> { need(a, 1, "tf"); CanvasTime.until(CanvasTime.moment(a[0], ctx.now), ctx.now.time, text(a.getOrNull(1)).lowercase(Locale.ROOT).ifEmpty { "auto" }) }
            "gv" -> { need(a, 1, "gv"); ctx.globals[text(a[0])] ?: "" }
            else -> CanvasPure.call(name, a)
        }
    }

    fun need(a: List<Any>, n: Int, name: String) { if (a.size < n) throw FormulaError("$name needs $n value${if (n == 1) "" else "s"}") }

    /** Which kinds of change a text's live markers follow, to know how often to redraw. */
    fun uses(textIn: String): Set<String> {
        val out = HashSet<String>()
        for (m in LIVE.findAll(textIn)) for (name in Regex("([a-z]+)\\(").findAll(m.groupValues[1]).map { it.groupValues[1] }) when (name) {
            "df", "tf" -> out.add("clock"); "bi" -> out.add("battery"); "mi" -> out.add("media"); "ni" -> out.add("notif")
            "si", "rm", "nc", "gv" -> out.add("other")
        }
        for (m in OLD.findAll(textIn)) out.add(if (m.groupValues[1] == "bi") "battery" else "clock")
        return out
    }

}
