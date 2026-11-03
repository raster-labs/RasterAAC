import { Board, Card, GRID_PRESETS, GRID_SIZES, GridSize, RawRow, newId } from './types.ts';

/** Original demonstration vocabulary; emoji are not proprietary Avaz symbols. */
const categories: { key: string; name: string; symbol: string; color: string; words: string }[] = [
  { key: 'core', name: 'Core words', symbol: '⭐', color: 'short words', words: 'I|👤,you|🫵,want|🙋,need|🤲,like|❤️,do not|🚫,more|➕,less|➖,yes|✅,no|❌,please|🙏,thank you|💝,help|🆘,stop|🛑,go|➡️,come|👋,look|👀,listen|👂,here|📍,there|👉,this|👇,that|☝️,my|👤,your|🫵' },
  { key: 'feel', name: 'Feelings', symbol: '😊', color: 'adjective', words: 'happy|😊,sad|😢,angry|😠,tired|🥱,excited|🤩,worried|😟,scared|😨,calm|😌,frustrated|😣,bored|😐,proud|😎,surprised|😮,comfortable|🛋️,uncomfortable|😖' },
  { key: 'food', name: 'Food', symbol: '🍽️', color: 'noun', words: 'rice|🍚,bread|🍞,apple|🍎,banana|🍌,orange|🍊,grapes|🍇,vegetables|🥦,egg|🥚,dal|🥣,idli|🍥,dosa|🥞,yogurt|🥛,biscuit|🍪,hungry|🍽️' },
  { key: 'drink', name: 'Drinks', symbol: '🥤', color: 'noun', words: 'water|💧,milk|🥛,juice|🧃,tea|🍵,hot|♨️,cold|🧊,cup|☕,glass|🥛,bottle|🍶,straw|🥤,thirsty|💦,full|✅' },
  { key: 'people', name: 'People', symbol: '👪', color: 'people', words: 'mother|👩,father|👨,sister|👧,brother|👦,grandmother|👵,grandfather|👴,friend|🤝,teacher|🧑‍🏫,doctor|🧑‍⚕️,family|👪,child|🧒,everyone|👥' },
  { key: 'actions', name: 'Actions', symbol: '🏃', color: 'verb', words: 'eat|🍴,drink|🥤,play|🧸,read|📖,write|✏️,draw|🖍️,walk|🚶,run|🏃,sit|🪑,stand|🧍,sleep|🛏️,wash|🧼,open|📂,close|📁,give|🤲,take|🤏' },
  { key: 'places', name: 'Places', symbol: '🏠', color: 'place', words: 'home|🏠,school|🏫,park|🌳,shop|🏪,hospital|🏥,bathroom|🚻,bedroom|🛏️,kitchen|🍳,outside|🌤️,inside|🏠,garden|🌻,playground|🛝' },
  { key: 'body', name: 'Body and care', symbol: '🩹', color: 'noun', words: 'head|🧑,hand|✋,foot|🦶,eyes|👀,ears|👂,mouth|👄,stomach|🫃,hurt|🩹,pain|🤕,toilet|🚽,medicine|💊,rest|🛌,clean|🧼,dirty|🟫' },
  { key: 'clothes', name: 'Clothes', symbol: '👕', color: 'noun', words: 'shirt|👕,trousers|👖,dress|👗,shoes|👟,socks|🧦,hat|🧢,coat|🧥,bag|🎒,wear|🧍,remove|➖,wet|💦,dry|☀️' },
  { key: 'colors', name: 'Colors', symbol: '🎨', color: 'adjective', words: 'red|🔴,blue|🔵,green|🟢,yellow|🟡,orange|🟠,purple|🟣,pink|🌸,black|⚫,white|⚪,brown|🟤,silver|🥈,gold|🥇' },
  { key: 'time', name: 'Questions and time', symbol: '❓', color: 'questions and time', words: 'what|❓,where|📍,who|👤,when|🕒,why|🤔,how|❔,now|⏰,later|⌛,today|📅,tomorrow|🌅,yesterday|🌇,morning|🌄,night|🌙,wait|⏳' },
];
export function starterSettings(grid: GridSize = 40): RawRow {
  return { vocab_type: 'normal', app_language: 'en_in', picture_per_screen: grid,
    message_box_on: true, pics_in_message_box_on: true, share_messages_on: true, is_auto_clear_message_box_on: false,
    navbar_on: true, navbar_position: 2, home_on: true, go_back_on: true, favourites_on: true, core_words_on: true,
    previous_page_on: true, next_page_on: true, search_on: true, page_swipe_on: true, auto_home_on: false,
    caption_position: 1, caption_size: 2, color_coding: 1, zoom_speed: 0, keyboard_zoom_speed: 0,
    tts_what_to_speak: 1, tts_speak_action_keys: true, keyboard_layout: 'en_qwe', prediction_on: true,
    current_word_prediction_on: true, next_word_prediction_on: true, picture_prediction_on: true, phonetic_prediction_on: false,
    spell_check_on: true, prediction_delay_on: 0, is_grammar_on: true, is_advanced_grammar_on: false,
    alert_on: false, mistake_on: false, mistake_button_audio_type: 'original', mistake_button_audio_data: null };
}
export function createStarterProfile(name = 'My communication', options: { id?: string; grid?: GridSize } = {}): Board {
  const grid = options.grid ?? 40; const now = new Date().toISOString();
  const placements: Board['placements'] = Object.create(null); const pictures: Board['pictures'] = Object.create(null);
  const roots: Board['roots'] = {}; const homeIds: Board['homeIds'] = {};
  for (const capacity of GRID_SIZES) {
    const columns = GRID_PRESETS[capacity].columns; const id = (key: string) => `starter:${capacity}:${key}`;
    const home = id('home'); roots[capacity] = home; homeIds[capacity] = home;
    placements[home] = { id: home, label: 'Home', kind: 'folder', parentId: null, grid: capacity, row: 0, col: 0, levelId: 'home', symbol: '🏠' };
    categories.forEach((category, categoryIndex) => {
      const folder = id(category.key);
      placements[folder] = { id: folder, label: category.name, kind: 'folder', parentId: home, grid: capacity,
        row: Math.floor(categoryIndex / columns), col: categoryIndex % columns, symbol: category.symbol, color: category.color, levelId: category.key };
      category.words.split(',').forEach((entry, wordIndex) => {
        const [label, symbol] = entry.split('|'); const key = `${category.key}:${wordIndex}`; const pictureId = `starter-picture:${key}`;
        pictures[pictureId] = { id: pictureId, label, color: category.color };
        const card: Card = { id: id(key), label, symbol, kind: 'word', parentId: folder, grid: capacity,
          row: Math.floor(wordIndex / columns), col: wordIndex % columns, color: category.color, pictureId, levelId: key };
        if (label === 'happy') card.forms = ['happy', 'happier', 'happiest'];
        placements[card.id] = card;
      });
    });
    // A genuine linked occurrence gives the starter pack a path-context example.
    const count = categories.find(c => c.key === 'clothes')!.words.split(',').length;
    placements[id('clothes:colors-link')] = { id: id('clothes:colors-link'), label: 'Colors', kind: 'folder', parentId: id('clothes'),
      grid: capacity, row: Math.floor(count / columns), col: count % columns, pointer: id('colors'), symbol: '🎨', levelId: 'clothes:colors-link' };
  }
  const settings = starterSettings(grid); settings.root_identifier = homeIds[grid]!;
  settings.favourites_folder_data = JSON.stringify({ folderId: `starter:${grid}:core`, linkedPagesetId: null, tagName: 'Core words' });
  return { id: options.id ?? newId('profile'), name, language: 'en-IN', grid, homeId: homeIds[grid]!, homeIds, roots, placements, pictures,
    settings, phrases: [{ id: 'starter-phrase-help', text: 'Please help me.' }, { id: 'starter-phrase-break', text: 'I need a break.' }], history: [],
    revision: 0, createdAt: now, updatedAt: now,
    source: { kind: 'starter', notice: 'Starter pack: original example vocabulary using emoji. This is not Avaz vocabulary or its proprietary symbol library.' } };
}
