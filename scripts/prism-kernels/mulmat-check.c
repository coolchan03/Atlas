// Checks ggml mul_mat on the Prism types against a float reference built from the dequantized weights.
#include "ggml.h"
#include "ggml-cpu.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int check(enum ggml_type t, int K, int M, int N) {
    struct ggml_init_params ip = { 256 * 1024 * 1024, NULL, false };
    struct ggml_context * ctx = ggml_init(ip);
    struct ggml_tensor * w = ggml_new_tensor_2d(ctx, t, K, M);
    struct ggml_tensor * x = ggml_new_tensor_2d(ctx, GGML_TYPE_F32, K, N);
    float * wf = malloc(sizeof(float) * K * M);
    for (int i = 0; i < K * M; i++) wf[i] = (float) ((i * 7919 % 13) - 6) / 6.0f;
    ggml_quantize_chunk(t, wf, w->data, 0, M, K, NULL);
    float * xf = (float *) x->data;
    for (int i = 0; i < K * N; i++) xf[i] = (float) ((i * 104729 % 17) - 8) / 8.0f;
    float * deq = malloc(sizeof(float) * K * M);
    const struct ggml_type_traits * tr = ggml_get_type_traits(t);
    for (int r = 0; r < M; r++) tr->to_float((char *) w->data + r * w->nb[1], deq + r * K, K);
    struct ggml_tensor * y = ggml_mul_mat(ctx, w, x);
    struct ggml_cgraph * g = ggml_new_graph(ctx);
    ggml_build_forward_expand(g, y);
    ggml_graph_compute_with_ctx(ctx, g, 2);
    double worst = 0, scale = 0;
    for (int n = 0; n < N; n++) for (int m = 0; m < M; m++) {
        double ref = 0;
        for (int k = 0; k < K; k++) ref += deq[m * K + k] * xf[n * K + k];
        double got = ((float *) y->data)[n * M + m];
        if (fabs(ref) > scale) scale = fabs(ref);
        if (!(fabs(got - ref) <= worst)) worst = isnan(got) ? INFINITY : fabs(got - ref);
    }
    int ok = worst <= 0.05 * (scale + 1);
    printf("%-7s K=%4d M=%d N=%d worst=%.4f scale=%.2f %s\n", ggml_type_name(t), K, M, N, worst, scale, ok ? "ok" : "WRONG");
    free(wf); free(deq); ggml_free(ctx);
    return ok;
}

// The token table is read with get_rows on the first decode (the warmup at load), so a type it cannot read stops the app.
static int check_rows(enum ggml_type t, int K) {
    struct ggml_init_params ip = { 64 * 1024 * 1024, NULL, false };
    struct ggml_context * ctx = ggml_init(ip);
    const int M = 8;
    struct ggml_tensor * w = ggml_new_tensor_2d(ctx, t, K, M);
    float * wf = malloc(sizeof(float) * K * M);
    for (int i = 0; i < K * M; i++) wf[i] = (float) ((i * 7919 % 13) - 6) / 6.0f;
    ggml_quantize_chunk(t, wf, w->data, 0, M, K, NULL);
    struct ggml_tensor * ids = ggml_new_tensor_1d(ctx, GGML_TYPE_I32, 2);
    ((int32_t *) ids->data)[0] = 5; ((int32_t *) ids->data)[1] = 2;
    struct ggml_tensor * y = ggml_get_rows(ctx, w, ids);
    struct ggml_cgraph * g = ggml_new_graph(ctx);
    ggml_build_forward_expand(g, y);
    ggml_graph_compute_with_ctx(ctx, g, 2);
    float * deq = malloc(sizeof(float) * K);
    const struct ggml_type_traits * tr = ggml_get_type_traits(t);
    tr->to_float((char *) w->data + 2 * w->nb[1], deq, K);
    int ok = 1;
    for (int k = 0; k < K; k++) if (fabsf(((float *) y->data)[K + k] - deq[k]) > 1e-6f) ok = 0;
    printf("%-7s get_rows K=%d %s\n", ggml_type_name(t), K, ok ? "ok" : "WRONG");
    free(wf); free(deq); ggml_free(ctx);
    return ok;
}

int main(void) {
    enum ggml_type types[] = { GGML_TYPE_PQ1_0, GGML_TYPE_PTQ1_0, GGML_TYPE_PQ2_0 };
    int widths[] = { 128, 256, 384, 512, 1152 };
    int bad = 0;
    for (int ti = 0; ti < 3; ti++) for (int wi = 0; wi < 5; wi++) for (int n = 1; n <= 3; n++)
        bad += !check(types[ti], widths[wi], 4, n);
    for (int ti = 0; ti < 3; ti++) bad += !check_rows(types[ti], 384);
    printf("%d wrong\n", bad);
    return bad ? 1 : 0;
}
