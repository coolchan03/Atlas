/**
 * Phrase bank for the trip planner. Each key is a short everyday phrase; each language maps the
 * keys it has to [text, pronunciation hint]. A key missing for a language is simply left out of
 * that trip's set. Written by an AI, not checked by native speakers yet.
 */

export type PhraseKey =
  | 'hello' | 'goodbye' | 'thanks' | 'bathroom' | 'howMuch' | 'check' | 'help'
  | 'n1' | 'n2' | 'n3' | 'n4' | 'n5' | 'n6' | 'n7' | 'n8' | 'n9' | 'n10'
  | 'trainLeaves' | 'trainArrives' | 'station' | 'ticket' | 'platform'
  | 'airport' | 'gate'
  | 'park'
  | 'cold' | 'snow' | 'coat' | 'xmas' | 'xmasMarket'
  | 'hot' | 'water';

/** The English meaning of each phrase, shown next to the target text. */
export const ENGLISH: Record<PhraseKey, string> = {
  hello: 'Hello', goodbye: 'Goodbye', thanks: 'Thank you', bathroom: 'Where is the bathroom?',
  howMuch: 'How much is it?', check: 'The check, please.', help: 'Help!',
  n1: 'One', n2: 'Two', n3: 'Three', n4: 'Four', n5: 'Five',
  n6: 'Six', n7: 'Seven', n8: 'Eight', n9: 'Nine', n10: 'Ten',
  trainLeaves: 'When does the train leave?', trainArrives: 'When does the train arrive?',
  station: 'Where is the station?', ticket: 'One ticket, please.', platform: 'Which platform?',
  airport: 'Where is the airport?', gate: 'Where is the gate?',
  park: 'Where can I park?',
  cold: 'It is very cold.', snow: 'Is there snow here?', coat: 'I need a warm coat.',
  xmas: 'Merry Christmas!', xmasMarket: 'Where is the Christmas market?',
  hot: 'It is very hot.', water: 'Water, please.',
};

export type Bank = Partial<Record<PhraseKey, [string, string]>>;

/** Phrase languages a native speaker has checked. None yet, so every trip's phrases are labelled "Needs a native check". */
const NATIVE_CHECKED: Partial<Record<string, true>> = {};
export const phrasesNativeChecked = (language: string): boolean => NATIVE_CHECKED[language] === true;

const NUMBERS_DE: Bank = {
  n1: ['eins', 'ynes'], n2: ['zwei', 'tsvy'], n3: ['drei', 'dry'], n4: ['vier', 'feer'], n5: ['fünf', 'fewnf'],
  n6: ['sechs', 'zex'], n7: ['sieben', 'ZEE-ben'], n8: ['acht', 'ahkht'], n9: ['neun', 'noyn'], n10: ['zehn', 'tsayn'],
};
const NUMBERS_ES: Bank = {
  n1: ['uno', 'OO-noh'], n2: ['dos', 'dohs'], n3: ['tres', 'trehs'], n4: ['cuatro', 'KWAH-troh'], n5: ['cinco', 'SEEN-koh'],
  n6: ['seis', 'sayss'], n7: ['siete', 'see-EH-teh'], n8: ['ocho', 'OH-choh'], n9: ['nueve', 'NWEH-veh'], n10: ['diez', 'dee-EHS'],
};
const NUMBERS_FR: Bank = {
  n1: ['un', 'uh(n)'], n2: ['deux', 'duh'], n3: ['trois', 'twah'], n4: ['quatre', 'KAHT-ruh'], n5: ['cinq', 'sank'],
  n6: ['six', 'sees'], n7: ['sept', 'set'], n8: ['huit', 'weet'], n9: ['neuf', 'nuhf'], n10: ['dix', 'dees'],
};
const NUMBERS_JA: Bank = {
  n1: ['いち', 'ee-chee'], n2: ['に', 'nee'], n3: ['さん', 'sahn'], n4: ['よん', 'yohn'], n5: ['ご', 'goh'],
  n6: ['ろく', 'roh-koo'], n7: ['なな', 'nah-nah'], n8: ['はち', 'hah-chee'], n9: ['きゅう', 'kyoo'], n10: ['じゅう', 'joo'],
};

/** Phrase sets by destination language code (the phrase-card codes in phrases/data.ts). */
export const BANK: Record<string, Bank> = {
  'de-DE': {
    ...NUMBERS_DE,
    hello: ['Hallo', 'HAH-loh'], goodbye: ['Auf Wiedersehen', 'owf VEE-der-zay-en'], thanks: ['Danke', 'DAHN-keh'],
    bathroom: ['Wo ist die Toilette?', 'voh ist dee toy-LEH-teh'], howMuch: ['Wie viel kostet das?', 'vee feel KOS-tet dahs'],
    check: ['Die Rechnung, bitte', 'dee REKH-noong BIT-teh'], help: ['Hilfe!', 'HIL-feh'],
    trainLeaves: ['Wann fährt der Zug ab?', 'vahn fairt dair tsoog ahp'], trainArrives: ['Wann kommt der Zug an?', 'vahn komt dair tsoog an'],
    station: ['Wo ist der Bahnhof?', 'voh ist dair BAHN-hof'], ticket: ['Eine Fahrkarte, bitte.', 'EYE-neh FAR-kar-teh BIT-teh'],
    platform: ['Welches Gleis?', 'VEL-khes glice'],
    airport: ['Wo ist der Flughafen?', 'voh ist dair FLOOK-hah-fen'], gate: ['Wo ist das Gate?', 'voh ist dahs gayt'],
    park: ['Wo kann ich parken?', 'voh kan ikh PAR-ken'],
    cold: ['Es ist sehr kalt.', 'es ist zair kalt'], snow: ['Liegt hier Schnee?', 'leekt heer shnay'],
    coat: ['Ich brauche eine warme Jacke.', 'ikh BROW-kheh EYE-neh VAR-meh YAH-keh'],
    xmas: ['Frohe Weihnachten!', 'FROH-eh VY-nakh-ten'], xmasMarket: ['Wo ist der Weihnachtsmarkt?', 'voh ist dair VY-nakhts-markt'],
    hot: ['Es ist sehr heiß.', 'es ist zair hice'], water: ['Wasser, bitte.', 'VAH-ser BIT-teh'],
  },
  'es-ES': {
    ...NUMBERS_ES,
    hello: ['Hola', 'OH-lah'], goodbye: ['Adiós', 'ah-dee-OHS'], thanks: ['Gracias', 'GRAH-see-ahs'],
    bathroom: ['¿Dónde está el baño?', 'DON-deh ehs-TAH el BAN-yoh'], howMuch: ['¿Cuánto cuesta?', 'KWAHN-toh KWES-tah'],
    check: ['La cuenta, por favor', 'lah KWEN-tah por fah-VOR'], help: ['¡Ayuda!', 'ah-YOO-dah'],
    trainLeaves: ['¿A qué hora sale el tren?', 'ah keh OH-rah sah-leh el tren'], trainArrives: ['¿A qué hora llega el tren?', 'ah keh OH-rah YEH-gah el tren'],
    station: ['¿Dónde está la estación?', 'DON-deh ehs-TAH lah ehs-tah-see-OHN'], ticket: ['Un billete, por favor.', 'oon bee-YEH-teh por fah-VOR'],
    platform: ['¿Qué andén es?', 'keh an-DEN ess'],
    airport: ['¿Dónde está el aeropuerto?', 'DON-deh ehs-TAH el ah-eh-roh-PWER-toh'], gate: ['¿Dónde está la puerta de embarque?', 'DON-deh ehs-TAH lah PWER-tah deh em-BAR-keh'],
    park: ['¿Dónde puedo aparcar?', 'DON-deh PWEH-doh ah-par-KAR'],
    cold: ['Hace mucho frío.', 'AH-seh MOO-choh FREE-oh'], snow: ['¿Hay nieve aquí?', 'eye NYEH-veh ah-KEE'],
    coat: ['Necesito un abrigo caliente.', 'neh-seh-SEE-toh oon ah-BREE-goh kah-lee-EN-teh'],
    xmas: ['¡Feliz Navidad!', 'feh-LEES nah-vee-DAD'], xmasMarket: ['¿Dónde está el mercado de Navidad?', 'DON-deh ehs-TAH el mer-KAH-doh deh nah-vee-DAD'],
    hot: ['Hace mucho calor.', 'AH-seh MOO-choh kah-LOR'], water: ['Agua, por favor.', 'AH-gwah por fah-VOR'],
  },
  'fr-FR': {
    ...NUMBERS_FR,
    hello: ['Bonjour', 'bon-ZHOOR'], goodbye: ['Au revoir', 'oh ruh-VWAR'], thanks: ['Merci', 'mair-SEE'],
    bathroom: ['Où sont les toilettes ?', 'oo sohn lay twah-LET'], howMuch: ['Combien ça coûte ?', 'kom-bee-AN sah KOOT'],
    check: ["L'addition, s'il vous plaît", 'la-dee-SYON seel voo PLEH'], help: ['Au secours !', 'oh suh-KOOR'],
    trainLeaves: ['À quelle heure part le train ?', 'ah kel UR par luh tran'], trainArrives: ['À quelle heure arrive le train ?', 'ah kel UR ah-REEV luh tran'],
    station: ['Où est la gare ?', 'oo eh lah gar'], ticket: ["Un billet, s'il vous plaît.", 'uh bee-YAY seel voo PLEH'],
    platform: ['Quel est le quai ?', 'kel eh luh KAY'],
    airport: ["Où est l'aéroport ?", 'oo eh lah-eh-roh-POR'], gate: ["Où est la porte d'embarquement ?", 'oo eh lah port dahn-bark-uh-MAHN'],
    park: ['Où puis-je me garer ?', 'oo pwee zhuh muh gah-RAY'],
    cold: ['Il fait très froid.', 'eel fay treh FRWAH'], snow: ['Y a-t-il de la neige ici ?', 'ee ah-teel duh lah NEZH ee-SEE'],
    coat: ["J'ai besoin d'un manteau chaud.", 'zhay buh-ZWAN dun mahn-TOH SHOH'],
    xmas: ['Joyeux Noël !', 'zhwah-YUH noh-EL'], xmasMarket: ['Où est le marché de Noël ?', 'oo eh luh mar-SHAY duh noh-EL'],
    hot: ['Il fait très chaud.', 'eel fay treh SHOH'], water: ["De l'eau, s'il vous plaît.", 'duh LOH seel voo PLEH'],
  },
  'ja-JP': {
    ...NUMBERS_JA,
    hello: ['こんにちは', 'kon-nee-chee-wah'], goodbye: ['さようなら', 'sah-yoh-nah-rah'], thanks: ['ありがとうございます', 'ah-ree-gah-toh go-zah-ee-mahs'],
    bathroom: ['トイレはどこですか？', 'toy-reh wah doh-koh dess-kah'], howMuch: ['いくらですか？', 'ee-koo-rah dess-kah'],
    check: ['お会計をお願いします', 'oh-kai-kay oh oh-neh-gai ee-tahs-mahs'], help: ['助けて！', 'tas-keh-teh'],
    trainLeaves: ['電車は何時に出発しますか？', 'densha wa nan-ji ni shup-pats shi-mas-ka'],
    trainArrives: ['電車は何時に着きますか？', 'densha wa nan-ji ni tsu-ki-mas-ka'],
    station: ['駅はどこですか？', 'eki wa doh-koh dess-ka'], ticket: ['切符を一枚ください。', 'kip-pu o ee-mai ku-dah-sai'],
    platform: ['何番線ですか？', 'nan-ban-sen dess-ka'],
    airport: ['空港はどこですか？', 'koh-koh wa doh-koh dess-ka'], gate: ['搭乗口はどこですか？', 'toh-joh-guchi wa doh-koh dess-ka'],
    park: ['駐車場はどこですか？', 'chuu-sha-joh wa doh-koh dess-ka'],
    cold: ['とても寒いです。', 'toh-te-mo sa-mui dess'], snow: ['ここに雪はありますか？', 'ko-ko ni yuki wa ari-mas-ka'],
    coat: ['暖かいコートが必要です。', 'atat-ka-i koh-toh ga hitsu-yoh dess'],
    xmas: ['メリークリスマス！', 'meh-ree-kuri-sumas'], xmasMarket: ['クリスマスマーケットはどこですか？', 'kuri-sumas maa-ket wa doh-koh dess-ka'],
    hot: ['とても暑いです。', 'toh-te-mo atsui dess'], water: ['お水をください。', 'o-mizu o ku-dah-sai'],
  },
};
