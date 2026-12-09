const en = {
  home: 'Home',
  homeLabel: 'CWrite Lite home',
  header: 'CWrite header',
  village: 'CWrite Creative village',
  navigation: 'Village destinations',
  places: 'Places',
  goTo: 'Go to ',
  explore: 'Scroll to explore',
  motto: ['Unleash Creativity,', 'Empower Expression'],
  language: 'Language',
  musicOn: 'Turn music on',
  musicOff: 'Turn music off',
  account: 'My account',
  openAccount: 'Open my account',
  feedback: 'Feedback',
  signOut: 'Sign out',
  destinations: {
    writing: {
      name: 'Writing Studio',
      description: 'Choose a topic on the map. Build characters and plan an idea, then write your own story or drama.',
      guide: 'Pick a topic, plan your ideas and write your own story or drama.',
    },
    bookshelf: {
      name: 'My Bookshelf',
      description: 'Find your saved stories and dramas, continue a draft, and see how your writing skills are growing.',
      guide: 'Open a story you saved, finish a draft or explore your writing growth.',
    },
    lab: {
      name: 'Wonder Lab',
      description: 'Play five games to discover words, sentence patterns, verb tenses, proverbs and new story ideas.',
      guide: 'Play five games and collect words, sentence patterns, verb tenses, proverbs and story ideas.',
    },
    camp: {
      name: 'My Backpack',
      description: 'Open the cards you collected in Wonder Lab. Pick a word, example or idea to use in your writing.',
      guide: 'Find the illustrated cards you collected and choose one to use in your writing.',
    },
    farm: {
      name: 'Value Farm',
      description: 'Visit your plants and see how the values in your stories and dramas help your farm grow.',
      guide: 'Visit your plants and discover the values growing in your writing.',
    },
  },
}

const traditional: typeof en = {
  home: '首頁',
  homeLabel: 'CWrite Lite 首頁',
  header: 'CWrite 網頁標頭',
  village: 'CWrite 創意村',
  navigation: '創意村導覽',
  places: '探索地點',
  goTo: '前往',
  explore: '向下捲動，探索更多',
  motto: ['釋放創意，', '自在表達'],
  language: '語言',
  musicOn: '開啟音樂',
  musicOff: '關閉音樂',
  account: '我的帳戶',
  openAccount: '開啟我的帳戶',
  feedback: '回饋',
  signOut: '登出',
  destinations: {
    writing: {
      name: '寫作工作室',
      description: '在地圖上選一個主題。設計角色、規劃情節，再寫出自己的故事或劇本。',
      guide: '選擇主題，整理點子，再寫出自己的故事或劇本。',
    },
    bookshelf: {
      name: '我的書架',
      description: '查看儲存的故事和劇本，繼續完成草稿，看看自己的寫作進步了多少。',
      guide: '翻閱儲存的作品、繼續完成草稿，或看看自己的寫作進度。',
    },
    lab: {
      name: '奇想實驗室',
      description: '透過五個遊戲探索詞彙、句式、動詞時態、諺語和新的故事點子。',
      guide: '玩遊戲，收集詞彙、句式、動詞時態、諺語和故事點子。',
    },
    camp: {
      name: '我的背包',
      description: '翻看在奇想實驗室收集的卡片，挑選詞語、例句或點子用在作品裡。',
      guide: '從收集的插畫卡中選一張，用在自己的作品裡。',
    },
    farm: {
      name: '品德農場',
      description: '看看農場裡的植物，也看看你的故事和劇本如何幫助農場成長。',
      guide: '看看你的植物，找出作品裡正在成長的品德。',
    },
  },
}

export const villageCopy = { en, 'zh-Hant': traditional }
export type VillagePlace = keyof typeof en.destinations
