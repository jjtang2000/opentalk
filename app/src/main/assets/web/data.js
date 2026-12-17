/* ===== OpenTalk 内置数据（参考 TalkScape / word-teacher 的场景与词本设计） ===== */

// 常用语句库
const PHRASE_BANK = {
  '日常口语': [
    {en:"It's nice to meet you.", zh:'很高兴认识你。', note:'初次见面的标准说法，语气自然友好。'},
    {en:'How is it going?', zh:'最近怎么样？', note:'比 How are you 更随意的打招呼方式。'},
    {en:'I am just hanging out.', zh:'我就随便待着 / 放松一下。', note:'口语中表示“没什么特别的事”。'},
    {en:'That sounds great!', zh:'听起来太棒了！', note:'表达赞同和期待的高频句。'},
    {en:'Could you say that again, please?', zh:'你能再说一遍吗？', note:'没听清时礼貌请求重复。'},
    {en:'Sorry, I did not catch that.', zh:'抱歉，我没听清。', note:'比“What?”更礼貌。'},
    {en:'I totally get it.', zh:'我完全明白。', note:'表示理解对方，拉近距离。'},
    {en:'Let me get back to you on that.', zh:'这个我回头再回复你。', note:'职场和日常都常用的缓冲句。'},
    {en:'No worries at all.', zh:'完全没关系。', note:'回应道歉时的轻松说法。'},
    {en:'I am down for it.', zh:'我愿意 / 我加入。', note:'美式口语，表示“我同意参加”。'}
  ],
  '出行旅行': [
    {en:'Where is the nearest subway station?', zh:'最近的车站在哪里？', note:'问路必备句型。'},
    {en:'I would like to check in, please.', zh:'我想办理入住。', note:'酒店前台标准表达。'},
    {en:'Can I get a window seat?', zh:'可以给我一个靠窗的座位吗？', note:'值机/订票时常用。'},
    {en:'How much does it cost?', zh:'这个多少钱？', note:'购物问价最基础的表达。'},
    {en:'Could you take a picture for me?', zh:'能帮我拍张照吗？', note:'旅行拍照万能句。'},
    {en:'I am afraid I am lost.', zh:'恐怕我迷路了。', note:'向人求助时的礼貌开场。'},
    {en:'Is this seat taken?', zh:'这个座位有人吗？', note:'餐厅、交通工具上常用。'},
    {en:'I would like to order, please.', zh:'我想点餐。', note:'餐厅点餐开场白。'}
  ],
  '商务职场': [
    {en:'Could we schedule a call?', zh:'我们能安排一个电话会议吗？', note:'约会议的地道说法。'},
    {en:'I will follow up with an email.', zh:'我会发邮件跟进。', note:'职场高频，显得专业。'},
    {en:'Let us circle back to this later.', zh:'这个我们稍后再讨论。', note:'会议中推迟话题的表达。'},
    {en:'Just to be on the same page…', zh:'为了确保我们理解一致…', note:'开会对齐认知的常用开头。'},
    {en:'That works for me.', zh:'这个时间/方案我可以。', note:'确认安排时的简洁回应。'},
    {en:'Could you clarify that point?', zh:'你能澄清一下这一点吗？', note:'礼貌地请求对方说明。'},
    {en:'I will keep you posted.', zh:'我会随时向你同步进展。', note:'表示会持续汇报。'},
    {en:'Let us touch base next week.', zh:'我们下周再联系。', note:'结束沟通时的常用语。'}
  ]
};

// 情景对话脚本：每轮 { who:'bot'|'me', text, zh, hint }
const SCENES = [
  {
    id:'restaurant', emoji:'🍽️', color:'#ffe8d6', title:'餐厅点餐', level:'入门',
    desc:'在餐厅入座、点餐、结账的完整流程', role:'你是顾客，我是服务员',
    turns:[
      {who:'bot', text:'Good evening! Table for one?', zh:'晚上好！一位吗？'},
      {who:'me', hint:'试着说：是的，一位。', expect:'yes', text:'Yes, just one please.'},
      {who:'bot', text:'Here is the menu. Can I get you something to drink first?', zh:'这是菜单。先来点喝的吗？'},
      {who:'me', hint:'试着说：我要一杯水。', expect:'water', text:'A glass of water, please.'},
      {who:'bot', text:'Sure. Are you ready to order?', zh:'好的。您准备点餐了吗？'},
      {who:'me', hint:'试着说：我要一份牛排。', expect:'order', text:'I will have the steak.'},
      {who:'bot', text:'Great choice. Would you like anything else?', zh:'好选择。还需要别的吗？'},
      {who:'me', hint:'试着说：不用了，谢谢。', expect:'no', text:'No, that is all. Thank you.'}
    ],
    summary:'地道表达：I will have…（我要点…）比 I want 更礼貌；That is all 表示“就这些”。'
  },
  {
    id:'airport', emoji:'✈️', color:'#dbeafe', title:'机场值机', level:'入门',
    desc:'值机、托运、选座、安检常用对话', role:'你是旅客，我是地勤',
    turns:[
      {who:'bot', text:'Good morning. May I see your passport and booking?', zh:'早上好。请出示护照和订单。'},
      {who:'me', hint:'递上证件时说：给你。', expect:'here', text:'Here you go.'},
      {who:'bot', text:'Thank you. Are you checking any bags?', zh:'谢谢。您有行李要托运吗？'},
      {who:'me', hint:'试着说：是的，托运一件。', expect:'one', text:'Yes, I have one bag to check.'},
      {who:'bot', text:'Would you prefer a window or aisle seat?', zh:'您想要靠窗还是过道的座位？'},
      {who:'me', hint:'试着说：靠窗，谢谢。', expect:'window', text:'A window seat, please.'},
      {who:'bot', text:'Here is your boarding pass. Gate B12, boarding at 9:40.', zh:'这是登机牌。B12登机口，9:40登机。'}
    ],
    summary:'地道表达：Here you go（给你）是递东西时的自然说法；check a bag 指托运行李。'
  },
  {
    id:'hotel', emoji:'🏨', color:'#e8e0ff', title:'酒店入住', level:'入门',
    desc:'预订、入住、询问设施与退房', role:'你是住客，我是前台',
    turns:[
      {who:'bot', text:'Welcome! How can I help you?', zh:'欢迎！有什么可以帮您？'},
      {who:'me', hint:'试着说：我有预订。', expect:'reservation', text:'I have a reservation.'},
      {who:'bot', text:'May I have your name, please?', zh:'请问您的名字是？'},
      {who:'me', hint:'试着说：我叫李明。', expect:'name', text:'My name is Li Ming.'},
      {who:'bot', text:'Found it. A double room for two nights. Breakfast is included.', zh:'找到了。双人间两晚，含早餐。'},
      {who:'me', hint:'试着问：健身房在哪里？', expect:'gym', text:'Where is the gym, please?'},
      {who:'bot', text:'It is on the second floor, open until 10 p.m.', zh:'在二楼，开放到晚上10点。'}
    ],
    summary:'地道表达：I have a reservation 是入住万能句；be included 表示“包含在内”。'
  },
  {
    id:'shopping', emoji:'🛍️', color:'#ffe4e6', title:'商场购物', level:'进阶',
    desc:'询价、试穿、砍价与付款', role:'你是顾客，我是店员',
    turns:[
      {who:'bot', text:'Hi there! Looking for anything in particular?', zh:'你好！有什么特别想找的吗？'},
      {who:'me', hint:'试着说：我在找一件外套。', expect:'looking', text:"I am looking for a jacket."},
      {who:'bot', text:'These are new arrivals. Would you like to try one on?', zh:'这些是新到的。想试穿一下吗？'},
      {who:'me', hint:'试着说：可以，尺码多大？', expect:'size', text:'Sure. What size is this?'},
      {who:'bot', text:'It is a medium. The fitting room is over there.', zh:'这是中码。试衣间在那边。'},
      {who:'me', hint:'试着问：能便宜点吗？', expect:'discount', text:'Can you give me a discount?'},
      {who:'bot', text:'I can take 10% off for you today.', zh:'今天可以给您打九折。'}
    ],
    summary:'地道表达：try on（试穿）、new arrivals（新品）、take 10% off（减价10%）。'
  },
  {
    id:'interview', emoji:'💼', color:'#dcfce7', title:'求职面试', level:'进阶',
    desc:'自我介绍、优势阐述与反问', role:'你是求职者，我是面试官',
    turns:[
      {who:'bot', text:'Thanks for coming in. Could you tell me a bit about yourself?', zh:'感谢前来。能简单介绍一下你自己吗？'},
      {who:'me', hint:'试着说：我在市场部有三年经验。', expect:'experience', text:'I have three years of experience in marketing.'},
      {who:'bot', text:'What would you say is your greatest strength?', zh:'你最大的优势是什么？'},
      {who:'me', hint:'试着说：我注重细节且善于沟通。', expect:'detail', text:'I am detail-oriented and a good communicator.'},
      {who:'bot', text:'Why do you want to join our team?', zh:'你为什么想加入我们团队？'},
      {who:'me', hint:'试着说：我欣赏贵公司的文化。', expect:'culture', text:'I admire your company culture.'},
      {who:'bot', text:'That is a great answer. Do you have any questions for me?', zh:'很好的回答。你有什么问题想问我吗？'}
    ],
    summary:'地道表达：detail-oriented（注重细节的）、I admire…（我欣赏…）是面试加分表达。'
  },
  {
    id:'smalltalk', emoji:'💬', color:'#fef3c7', title:'闲聊破冰', level:'入门',
    desc:'和外国人自然开启并维持话题', role:'随意聊天',
    turns:[
      {who:'bot', text:'Hey! How was your weekend?', zh:'嘿！周末过得怎么样？'},
      {who:'me', hint:'试着说：不错，我去爬山了。', expect:'weekend', text:'It was good. I went hiking.'},
      {who:'bot', text:'Nice! Where did you go?', zh:'不错！你去哪儿了？'},
      {who:'me', hint:'试着说：附近的山。', expect:'mountain', text:'A mountain near the city.'},
      {who:'bot', text:'That sounds fun. I love outdoor activities too.', zh:'听起来很有趣。我也喜欢户外活动。'},
      {who:'me', hint:'试着反问：你平时喜欢做什么？', expect:'you', text:'What do you usually do for fun?'},
      {who:'bot', text:'Mostly reading and cooking. Seen any good movies lately?', zh:'主要是看书和做饭。最近看好电影了吗？'}
    ],
    summary:'地道表达：反问 What do you usually do for fun? 让对话自然延续，是闲聊的关键。'
  }
];

// 中英常用短语词典（翻译演示用）—— 覆盖日常/旅行/点餐高频句
const TRANS_DICT = {
  // —— 中 → 英 ——
  '你好':'Hello','嗨':'Hi','早上好':'Good morning','晚上好':'Good evening','下午好':'Good afternoon',
  '谢谢':'Thank you','谢谢你':'Thank you','非常感谢':'Thank you very much','不客气':'You are welcome',
  '抱歉':'Sorry','对不起':'I am sorry','没关系':'No worries','没事':'It is fine','再见':'Goodbye',
  '拜拜':'Bye','回头见':'See you later','是的':'Yes','不是':'No','好的':'OK','请':'Please',
  '我很好':'I am fine','你怎么样':'How are you','你好吗':'How are you','最近怎么样':'How is it going',
  '很高兴认识你':'Nice to meet you','我也很高兴认识你':'Nice to meet you too','我叫李明':'My name is Li Ming',
  '你叫什么名字':'What is your name','我来自中国':'I am from China','我不会说英语':'I do not speak English',
  '我不明白':'I do not understand','我听不懂':'I cannot understand','请说慢一点':'Could you speak more slowly',
  '请再说一遍':'Could you say that again','你能帮我吗':'Can you help me','当然可以':'Of course',
  '我不知道':'I do not know','让我想想':'Let me think','没问题':'No problem','没关系':'It is okay',
  '我想点餐':'I would like to order','我要一杯咖啡':'I would like a coffee','我要一杯水':'A glass of water, please',
  '这个多少钱':'How much is this','多少钱':'How much is it','太贵了':'That is too expensive','能便宜点吗':'Can you give me a discount',
  '卫生间在哪里':'Where is the restroom','车站在哪里':'Where is the station','这是什么地方':'Where am I',
  '我迷路了':'I am lost','请帮我':'Please help me','我饿了':'I am hungry','我渴了':'I am thirsty',
  '我累了':'I am tired','我很开心':'I am very happy','我喜欢英语':'I like English','我在学习英语':'I am learning English',
  '今天天气很好':'The weather is nice today','祝你有美好的一天':'Have a nice day','晚安':'Good night',
  '一路顺风':'Have a safe trip','欢迎':'Welcome','请进':'Please come in','请坐':'Please have a seat',
  '等一下':'Wait a moment','快点':'Hurry up','小心':'Be careful','加油':'You can do it',
  '恭喜':'Congratulations','生日快乐':'Happy birthday','新年快乐':'Happy New Year',
  '我爱中国':'I love China','我爱你':'I love you','我想回家':'I want to go home',
  '我们开始吧':'Let us get started','我同意':'I agree','我明白了':'I see','没关系':'Never mind',
  // —— 英 → 中 ——
  'hello':'你好','hi':'嗨','hey':'嘿','good morning':'早上好','good afternoon':'下午好','good evening':'晚上好',
  'thank you':'谢谢','thanks':'谢谢','thank you very much':'非常感谢','you are welcome':'不客气','sorry':'抱歉',
  'i am sorry':'对不起','no worries':'没关系','goodbye':'再见','bye':'拜拜','see you':'回头见','see you later':'回头见',
  'yes':'是的','no':'不是','ok':'好的','okay':'好的','please':'请','of course':'当然可以','no problem':'没问题',
  'how are you':'你好吗','how is it going':'最近怎么样','i am fine':'我很好','i am good':'我很好',
  'nice to meet you':'很高兴认识你','nice to meet you too':'我也很高兴认识你','what is your name':'你叫什么名字',
  'my name is':'我叫','i am from china':'我来自中国','where are you from':'你来自哪里',
  'i do not speak english':'我不会说英语','i do not understand':'我不明白','i cannot understand':'我听不懂',
  'could you speak more slowly':'请说慢一点','could you say that again':'请再说一遍','can you help me':'你能帮我吗',
  'help':'救命','please help me':'请帮我','i do not know':'我不知道','let me think':'让我想想',
  'i would like to order':'我想点餐','a glass of water':'一杯水','how much is it':'多少钱','how much is this':'这个多少钱',
  'that is too expensive':'太贵了','where is the restroom':'卫生间在哪里','where is the station':'车站在哪里',
  'i am lost':'我迷路了','i am hungry':'我饿了','i am thirsty':'我渴了','i am tired':'我累了','i am happy':'我很开心',
  'i like english':'我喜欢英语','i am learning english':'我在学习英语','the weather is nice':'天气很好',
  'have a nice day':'祝你有美好的一天','good night':'晚安','welcome':'欢迎','come in':'请进','have a seat':'请坐',
  'wait a moment':'等一下','hurry up':'快点','be careful':'小心','you can do it':'加油','congratulations':'恭喜',
  'happy birthday':'生日快乐','happy new year':'新年快乐','i love you':'我爱你','i want to go home':'我想回家',
  'let us get started':'我们开始吧','i agree':'我同意','i see':'我明白了','never mind':'没关系',
  'what is this':'这是什么','what happened':'发生了什么','how much':'多少钱','where is':'在哪里'
};

// 陪练陪聊：关键词 → 英语回复（含中文释义）
const REPLY_RULES = [
  {k:['hello','hi','hey','你好','嗨'], en:'Hey there! Great to talk with you. How has your day been so far?', zh:'嘿！很高兴和你聊天。你今天过得怎么样？'},
  {k:['how are you','你好吗','怎么样'], en:"I am doing well, thanks for asking! How about you — what have you been up to?", zh:'我很好，谢谢关心！你呢，最近在忙什么？'},
  {k:['name','名字','叫我'], en:'Nice to meet you! I am OpenTalk, your English practice buddy. What should I call you?', zh:'很高兴认识你！我是 OpenTalk，你的英语陪练。我该怎么称呼你？'},
  {k:['from','来自','哪里人'], en:'I am from the cloud! But seriously — where are you from? I love hearing about different places.', zh:'我来自“云端”！说真的——你来自哪里？我很喜欢听不同的地方。'},
  {k:['work','job','工作','职业'], en:'That is interesting. What do you do for a living? Tell me about your work!', zh:'真有意思。你是做什么工作的？跟我说说吧！'},
  {k:['like','love','喜欢','爱好','hobby'], en:'Me too! Tell me more — what do you like about it? I love learning new things.', zh:'我也是！多说一点——你喜欢它什么？我喜欢学新东西。'},
  {k:['food','eat','food','吃','美食','餐厅'], en:'Yummy topic! What is your favorite food? I could talk about food all day.', zh:'好吃的话题！你最喜欢什么食物？我能聊一整天美食。'},
  {k:['travel','trip','旅行','旅游','去'], en:'Travel is the best! Where would you love to go someday? Any dream destination?', zh:'旅行最棒了！你最想去哪里？有梦想中的目的地吗？'},
  {k:['weather','天气'], en:'The weather here is perfect for a chat. How is the weather where you are?', zh:'这里天气很适合聊天。你那边天气怎么样？'},
  {k:['how much','price','多少钱','价格'], en:'Good question! Could you tell me what you are looking at? I can help you ask about the price.', zh:'好问题！能告诉我你在看什么吗？我可以帮你问价格。'},
  {k:['thanks','thank','谢谢'], en:'You are very welcome! Happy to help. Anything else you would like to practice?', zh:'不客气！很乐意帮忙。还想练点别的吗？'},
  {k:['sorry','抱歉','对不起'], en:'No worries at all! Take your time. Try saying it again in English — I am listening.', zh:'完全没关系！慢慢来。试着再用英语说一遍——我在听。'},
  {k:['bye','goodbye','再见'], en:'See you soon! Keep practicing and talking to yourself in English every day. Bye!', zh:'回头见！坚持练习，每天用英语自言自语。再见！'},
  {k:['help','帮助','帮我'], en:'Of course! What would you like help with? You can ask me anything.', zh:'当然可以！你需要什么帮助？什么都可以问我。'}
];

const GENERIC_REPLIES = [
  {en:'That is really interesting! Tell me more about it — I am all ears.', zh:'真有意思！再多说一点——我洗耳恭听。'},
  {en:'I see what you mean. What made you think of that?', zh:'我明白你的意思。你怎么想到这个的？'},
  {en:'Nice! And how did that make you feel?', zh:'不错！那让你感觉怎么样？'},
  {en:'Cool. Let us keep the conversation going — what happened next?', zh:'酷。咱们继续聊——接下来发生了什么？'},
  {en:'Great point! In English, you could also say it this way. Want to try?', zh:'说得好！用英语还可以这样说。想试试吗？'}
];
