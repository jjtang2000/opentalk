/* ===== OpenTalk 核心逻辑 ===== */
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];

const state = {
  page:'chat',
  engine: localStorage.getItem('ot_engine') || 'demo',
  provider: localStorage.getItem('ot_provider') || 'deepseek',
  apiKey: localStorage.getItem('ot_key') || '',
  ollamaUrl: localStorage.getItem('ot_ollama_url') || 'http://localhost:11434',
  ollamaModel: localStorage.getItem('ot_ollama_model') || 'gemma3-4b-local',
  rate: parseFloat(localStorage.getItem('ot_rate') || '1'),
  topic:'daily',
  reciteCat:'日常口语',
  reciteIdx:0,
  mastery: JSON.parse(localStorage.getItem('ot_mastery') || '{}'),
  transFrom:'zh',
  scene:null,
  sceneStep:0,
  chatHistory:[]
};

/* ---------- 通用工具 ---------- */
let toastTimer;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(()=>t.classList.remove('show'), 2200);
}
function now(){ const d=new Date(); return d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}); }
function tick(){ $('#clock').textContent = now(); }
setInterval(tick, 30000); tick();

/* ---------- 语音引擎 ---------- */
const Speech = {
  synth: window.speechSynthesis,
  recog: null,
  wantListening: false,
  currentLang: 'en-US',

  supported(){ return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },

  pickVoice(lang){
    const voices = this.synth ? this.synth.getVoices() : [];
    const prefix = lang.slice(0,2).toLowerCase();
    return voices.find(v => v.lang.toLowerCase().startsWith(prefix)) || voices[0] || null;
  },

  speak(text, lang='en-US', onDone){
    if(!this.synth){ toast('当前浏览器不支持语音朗读'); if(onDone) onDone(); return; }
    this.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = this.pickVoice(lang);
    if(v) u.voice = v;
    u.lang = lang; u.rate = state.rate; u.pitch = 1;
    u.onend = ()=>{ if(onDone) onDone(); };
    u.onerror = ()=>{ if(onDone) onDone(); };
    this.synth.speak(u);
    this._activeUtter = u;
  },

  cancel(){ if(this.synth) this.synth.cancel(); this._activeUtter = null; },
  isSpeaking(){ return this.synth ? this.synth.speaking : false; },

  // 语音识别：continuous=true 用于陪练连续对话；false 用于单次输入
  // onStable: 已确认(final)文字的增量回调（只增不减，适合逐句增量翻译，避免闪烁）
  // onLive:   含临时(interim)文字的完整文本（会反复变化，仅用于原文显示）
  listen({continuous=false, lang='en-US', onLive, onStable, onFinal, onEnd}={}){
    this.stopListen();
    if(!this.supported()){
      toast('当前浏览器不支持语音识别，请用文字输入');
      onEnd && onEnd(); return;
    }
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new R();
    rec.continuous = continuous;
    rec.interimResults = true;
    rec.lang = lang;
    this.currentLang = lang;
    this.wantListening = true;
    let finalBuf = '';

    rec.onstart = ()=>{
      // 用户一开口就打断正在朗读的 AI（实现 barge-in）
      if(this.isSpeaking()) this.cancel();
    };
    rec.onresult = (e)=>{
      let interim = '', final = '';
      for(let i=e.resultIndex;i<e.results.length;i++){
        const r = e.results[i];
        if(r.isFinal) final += r[0].transcript; else interim += r[0].transcript;
      }
      if(final){
        finalBuf += final;
        if(!continuous){ onFinal && onFinal(finalBuf.trim()); }
        else onStable && onStable(final);   // 只把新确认的这段文字送去做增量翻译
      }
      onLive && onLive((finalBuf + ' ' + interim).trim());
    };
    rec.onerror = (e)=>{
      if(e.error === 'no-speech'){ /* 静默忽略 */ }
      else if(e.error === 'not-allowed'){ toast('请允许使用麦克风权限'); this.wantListening=false; }
    };
    rec.onend = ()=>{
      if(continuous && finalBuf.trim()){ onFinal && onFinal(finalBuf.trim()); finalBuf=''; }
      if(continuous && this.wantListening){
        // Chrome 会在静音后自动结束，这里温和重启以维持“免按键”连续监听
        setTimeout(()=>{ try{ if(this.wantListening) rec.start(); }catch(err){} }, 250);
      } else {
        onEnd && onEnd();
      }
    };
    this.recog = rec;
    try{ rec.start(); }catch(err){ toast('无法启动麦克风'); }
  },

  stopListen(){
    this.wantListening = false;
    if(this.recog){ try{ this.recog.stop(); }catch(err){} this.recog = null; }
    if(window.NativeASR){ try{ window.NativeASR.stop(); }catch(err){} }
  }
};

/* ============================================================
   原生离线识别桥接（Android WebView + sherpa-onnx/SenseVoice）
   当页面运行在原生壳里、注入了 window.NativeASR 时，把识别层
   切换到原生引擎：连续听 + VAD 断句 + partial/final 双通道，
   完全离线、不依赖 Google 服务。网页版无此桥则自动回退浏览器方案。
   ============================================================ */
(function(){
  if(!window.NativeASR) return;               // 网页版：保持浏览器方案
  const A = window.NativeASR;
  Speech.supported = ()=>true;                // 原生引擎永远可用（模型就绪后）

  // 保存回调，供原生 onPartial/onStable/onFinal 调用
  Speech._nativeCbs = null;

  // 原生 → JS：临时文字（原文区实时刷新）
  window.onNativePartial = (text)=>{
    const c = Speech._nativeCbs;
    if(c && c.onLive) c.onLive(text || '');
  };
  // 原生 → JS：VAD 断句后的确认文字（增量，只增不减）
  // 连续模式送 onStable（逐句增量翻译）；单次模式直接 onFinal（提交结果）
  window.onNativeStable = (text)=>{
    const c = Speech._nativeCbs;
    if(!c || !text) return;
    if(c.continuous){
      if(c.onStable) c.onStable(text);
      else if(c.onFinal) c.onFinal(text);   // 如聊天页只注册了 onFinal
    } else {
      c.onFinal && c.onFinal(text);         // 背诵/情景：单次识别结果
    }
    if(Speech._nativeFinalBuf !== undefined) Speech._nativeFinalBuf += text;
  };
  // 原生 → JS：用户点停止时的收尾（仅连续模式；单次已在 onStable 提交，避免重复）
  window.onNativeFinal = ()=>{
    const c = Speech._nativeCbs;
    const buf = Speech._nativeFinalBuf || '';
    if(c && c.continuous && c.onFinal && buf.trim()) c.onFinal(buf.trim());
    Speech._nativeFinalBuf = '';
  };
  window.onNativeError = (msg)=>{ toast('语音识别：' + msg); };

  Speech.listen = function({continuous=false, lang='en-US', onLive, onStable, onFinal, onEnd}={}){
    this.stopListen();
    this._nativeCbs = {continuous, onLive, onStable, onFinal, onEnd};
    Speech._nativeFinalBuf = '';
    this.wantListening = true;
    if(this.isSpeaking()) this.cancel();      // barge-in：开口即停朗读
    // lang: en-US/zh-CN → 原生用 auto（SenseVoice 自动判中英，更省心）
    try{ A.start('auto'); }
    catch(err){ toast('无法启动离线识别'); this._nativeCbs=null; onEnd && onEnd(); }
  };
  Speech.stopListen = function(){
    this.wantListening = false;
    this._nativeCbs = null;
    try{ A.stop(); }catch(err){}
  };

  // 模型未下载时给出明确引导（App 首次启动原生层会弹下载）
  window.__nativeAsrReady = ()=>{ try{ return A.ready(); }catch(e){ return false; } };
})();

/* ============================================================
   原生语音朗读桥接（Android 系统 TextToSpeech）
   Android WebView 普遍不提供 window.speechSynthesis，导致"当前浏览器
   不支持语音朗读"。注入 window.NativeTTS 后改用系统 TTS 引擎朗读。
   网页版无此桥则自动回退浏览器方案。
   ============================================================ */
(function(){
  const T = window.NativeTTS; // 可能为 null（网页版）
  let ttsWarned = false;
  let netAudio = null;       // 当前网络朗读的 <audio>
  let speakToken = 0;        // 打断用：只有最新一次朗读生效
  let speakDoneCb = null;    // 朗读结束回调（读完自动恢复监听）

  function fireDone(token){
    if(token !== speakToken) return;        // 已被打断/被新朗读取代
    const cb = speakDoneCb; speakDoneCb = null;
    if(cb) { try{ cb(); }catch(e){} }
  }

  /* ---- 网络朗读兜底：系统 TTS 没英文包时也能出声 ---- */
  function netUrl(text, lang){
    const q = encodeURIComponent(text);
    const isZh = /^zh/i.test(lang);
    // 中文：Google（百度中文接口不稳）；英文：百度（国内稳），失败再退 Google
    if(isZh) return ['https://translate.google.com/translate_tts?ie=UTF-8&q='+q+'&tl=zh-CN&client=tw-ob'];
    return [
      'https://fanyi.baidu.com/gettts?lan=en&text='+q+'&spd=3&source=web',
      'https://translate.google.com/translate_tts?ie=UTF-8&q='+q+'&tl=en&client=tw-ob'
    ];
  }
  function stopNet(){
    if(netAudio){ try{ netAudio.pause(); }catch(e){} netAudio.src=''; netAudio=null; }
  }
  function netSpeak(text, lang, token){
    const urls = netSpeak.urls || netUrl(text, lang);
    let i = 0;
    const tryNext = ()=>{
      if(token !== speakToken) return;             // 已被新的朗读/打断取代
      if(i >= urls.length){ if(!ttsWarned){ toast('朗读失败：网络不可用，请检查网络'); ttsWarned=true; } fireDone(token); return; }
      const url = urls[i++];
      try{
        stopNet();
        const a = new Audio();
        netAudio = a;
        a.src = url;
        a.playbackRate = Math.min(2, Math.max(0.5, state.rate || 1));
        a.onerror = ()=>{ if(token===speakToken) tryNext(); };
        a.onended = ()=>{ fireDone(token); };
        const p = a.play();
        if(p && p.catch) p.catch(()=>{ if(token===speakToken) tryNext(); });
      }catch(e){ if(token===speakToken) tryNext(); }
    };
    tryNext();
  }

  if(!T){
    // 网页版：用浏览器 speechSynthesis（保持原有行为）
    Speech.cancel = function(){
      speakToken++; stopNet();
      try{ window.speechSynthesis && window.speechSynthesis.cancel(); }catch(e){}
    };
    return;
  }

  function withTts(fn, onFail, tries){
    tries = tries || 0;
    try{ if(T.ready()) { fn(); return; } }catch(e){}
    if(tries < 4){ setTimeout(()=>withTts(fn, onFail, tries+1), 500); }
    else { onFail && onFail(); }
  }

  Speech.speak = function(text, lang='en-US', onDone){
    if(!text){ if(onDone) onDone(); return; }
    this.cancel();
    const myToken = ++speakToken;
    const token = myToken;
    speakDoneCb = onDone || null;
    let status = 'ok';
    try{ status = T.voiceStatus ? T.voiceStatus(lang) : 'ok'; }catch(e){}
    // 系统引擎缺语音包/未就绪 → 直接用网络兜底
    if(status === 'no-data' || status === 'missing'){
      netSpeak(text, lang, token); return;
    }
    withTts(()=>{
      if(token !== speakToken) return;
      let ok = false;
      try{ ok = T.speak(text, lang, state.rate || 1); }catch(e){}
      if(ok === false) netSpeak(text, lang, token);  // 系统朗读调用失败 → 网络兜底
    }, ()=>{ if(token===speakToken) netSpeak(text, lang, token); });
  };

  Speech.cancel = function(){
    speakToken++; stopNet(); speakDoneCb = null;
    try{ T.cancel(); }catch(e){}
  };
  Speech.isSpeaking = function(){
    try{ if(T.isSpeaking && T.isSpeaking()) return true; }catch(e){}
    return !!(netAudio && !netAudio.paused && !netAudio.ended);
  };

  // 系统 TTS 朗读完成 → 触发回调（读完自动恢复监听）
  window.onTtsDone = ()=>{ fireDone(speakToken); };
  window.onTtsError = (id, msg)=>{ /* 兜底已在 speak 分支处理 */ };
})();

/* ---------- 回复生成（演示模式） ---------- */
function polishEnglish(t){
  return t.replace(/\bi\b/g,'I').replace(/([.!?])\s*([a-z])/g, (m,a,b)=>a+' '+b.toUpperCase());
}
function demoReply(text){
  const lower = text.toLowerCase();
  let hit = null;
  for(const r of REPLY_RULES){
    if(r.k.some(k => lower.includes(k.toLowerCase()))){ hit = r; break; }
  }
  if(!hit) hit = GENERIC_REPLIES[Math.floor(Math.random()*GENERIC_REPLIES.length)];
  let tip = '';
  if(/[a-zA-Z]/.test(text)){
    const p = polishEnglish(text);
    if(p !== text) tip = '小提示：句首的 I 要大写，句首单词也要大写哦。';
  }
  return {en:hit.en, zh:hit.zh, tip};
}

/* ---------- 免费在线翻译（MyMemory，无需 Key，CORS 支持） ---------- */
// 长文本按标点切成 <=450 字符的片段，规避免费接口 500 字符上限
function splitLongText(text, max){
  if(text.length<=max) return [text];
  const raw=text.split(/([。！？!?；;，,])/);
  const units=[];
  for(let i=0;i<raw.length;i+=2) units.push((raw[i]||'')+(raw[i+1]||''));
  const out=[]; let buf='';
  for(const p of units){
    if(buf && (buf+p).length>max){ out.push(buf); buf=p; }
    else buf+=p;
  }
  if(buf) out.push(buf);
  const final=[];
  for(const s of out){
    if(s.length<=max) final.push(s);
    else for(let i=0;i<s.length;i+=max) final.push(s.slice(i,i+max));
  }
  return final;
}
// 主力：Google 翻译端点（免费、无 Key、CORS 开放、快、无每日额度限制）
// 国内若无法访问 Google，会自动回退到 MyMemory
async function fetchGoogle(text, from, to){
  try{
    const sl=from==='zh'?'zh-CN':from, tl=to==='zh'?'zh-CN':to;
    const url=`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`;
    const ctrl=new AbortController(); const timer=setTimeout(()=>ctrl.abort(),6000);
    const res=await fetch(url,{signal:ctrl.signal}); clearTimeout(timer);
    if(!res.ok) return null;
    const data=await res.json();
    const arr=data && data[0];
    if(!Array.isArray(arr)) return null;
    const t=arr.map(s=>(s && s[0]) || '').join('').trim();
    return t || null;
  }catch(e){ return null; }
}
async function fetchMyMemory(text, from, to){
  try{
    const pair=`${from==='zh'?'zh-CN':from}|${to==='zh'?'zh-CN':to}`;
    const url=`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`;
    const ctrl=new AbortController(); const timer=setTimeout(()=>ctrl.abort(),8000);
    const res=await fetch(url,{signal:ctrl.signal}); clearTimeout(timer);
    if(!res.ok) return null;
    const data=await res.json();
    const t=(data.responseData?.translatedText||'').trim();
    if(!t || /INVALID|MYMEMORY WARNING|QUERY LENGTH LIMIT|YOU USED ALL/i.test(t)) return null;
    return t;
  }catch(e){ return null; }
}
async function translateFree(text, from, to){
  if(!text || !text.trim()) return null;
  const segs=splitLongText(text.trim(),450);
  async function one(seg){
    let r=await fetchGoogle(seg,from,to);      // 优先 Google
    if(!r) r=await fetchMyMemory(seg,from,to); // 回退 MyMemory
    return r;
  }
  if(segs.length===1) return await one(segs[0]);
  const parts=await Promise.all(segs.map(one));
  return parts.map((r,i)=> r || segs[i]).join(' '); // 失败片段保留原文
}

/* ---------- 云端 / 本地 LLM 调用 ---------- */
async function llmReply(text, systemPrompt){
  if(state.engine === 'ollama'){
    const res = await fetch(`${state.ollamaUrl}/api/chat`,{
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({model:state.ollamaModel, stream:false,
        messages:[{role:'system',content:systemPrompt},{role:'user',content:text}]})
    });
    const data = await res.json();
    return data.message?.content || '（模型未返回内容）';
  }
  if(state.provider === 'deepseek'){
    const res = await fetch('https://api.deepseek.com/v1/chat/completions',{
      method:'POST', headers:{'Content-Type':'application/json','Authorization':`Bearer ${state.apiKey}`},
      body:JSON.stringify({model:'deepseek-flash', thinking:{type:'disabled'},
        messages:[{role:'system',content:systemPrompt},{role:'user',content:text}]})});
    const data = await res.json();
    if(!res.ok || data.error){
      const msg = data?.error?.message || ('HTTP '+res.status);
      throw new Error(msg);
    }
    return data.choices?.[0]?.message?.content || '（模型未返回内容，请检查 Key）';
  }
  if(state.provider === 'gemini'){
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${state.apiKey}`;
    const res = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({systemInstruction:{parts:[{text:systemPrompt}]},contents:[{role:'user',parts:[{text}]}]})});
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '（模型未返回内容）';
  }
  const res = await fetch('https://api.openai.com/v1/chat/completions',{
    method:'POST', headers:{'Content-Type':'application/json','Authorization':`Bearer ${state.apiKey}`},
    body:JSON.stringify({model:'gpt-4o-mini',messages:[{role:'system',content:systemPrompt},{role:'user',content:text}]})});
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '（模型未返回内容）';
}

function engineLabel(){
  return {demo:'演示模式', realtime:'云端 AI 陪练', ollama:'本地 Ollama'}[state.engine] || '演示模式';
}
// 聊天页顶部引导：明确告诉用户如何开启真正的 AI 对话
function refreshSetupBanner(){
  const b = $('#setupBanner'); if(!b) return;
  const realReady = state.engine==='ollama' || (state.engine!=='demo' && !!state.apiKey);
  if(realReady){ b.hidden = true; return; }
  b.hidden = false;
  if(state.engine==='demo' && !state.apiKey){
    b.innerHTML = '当前是演示模式，回复是固定句子。想要像豆包一样真正聊天：点这里填 DeepSeek Key，并选「云端 AI 陪练」→';
  } else if(state.engine!=='demo' && !state.apiKey){
    b.innerHTML = '已选云端引擎但没填 Key，对话仍是演示回复。点这里粘贴 DeepSeek Key →';
  } else {
    b.innerHTML = '当前是演示模式。点这里切换到云端 AI 陪练，才能真正对话 →';
  }
}
function refreshEngineChip(){
  const chip = $('#engineChip');
  chip.className = 'engine-chip ' + (state.engine==='demo'?'':state.engine);
  chip.querySelector('span').textContent = engineLabel();
}

/* ============================================================
   模块 1：AI 陪练对话
   ============================================================ */
function addMsg(who, text, zh, tip){
  const wrap = document.createElement('div');
  wrap.className = 'msg-row ' + (who==='me'?'me':'bot');
  const av = document.createElement('div'); av.className='bot-avatar'; av.textContent = who==='me'?'我':'O';
  const bw = document.createElement('div'); bw.className='bubble-wrap';
  const bub = document.createElement('div'); bub.className='msg '+who;
  bub.textContent = text;
  if(zh){ const z=document.createElement('span'); z.className='msg-zh'; z.textContent=zh; bub.appendChild(z); }
  if(tip){ const t=document.createElement('span'); t.className='msg-tip'; t.textContent='✍️ '+tip; bub.appendChild(t); }
  bw.appendChild(bub);
  if(who==='bot'){
    const s=document.createElement('button'); s.className='speak-msg';
    s.innerHTML='<svg viewBox="0 0 24 24"><path d="M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7"/></svg> 朗读';
    s.onclick = ()=>Speech.speak(text,'en-US');
    bw.appendChild(s);
  }
  wrap.appendChild(av); wrap.appendChild(bw);
  $('#chatMessages').appendChild(wrap);
  const sc=$('#chatScroll'); sc.scrollTop = sc.scrollHeight;
}

async function submitChat(text, onDone){
  text = text.trim(); if(!text){ if(onDone) onDone(); return; }
  addMsg('me', text, '', /[\u4e00-\u9fa5]/.test(text)?'试着用英语说出来，我会帮你纠正～':'');
  $('#chatTextInput').value='';
  let reply;
  const needKey = state.engine!=='ollama' && state.engine!=='demo' && !state.apiKey;
  const finish = ()=>{ if(onDone) onDone(); };
  if(state.engine==='demo' || needKey){
    if(needKey){
      // 用户选了云端引擎却没填 Key：说清楚原因，别让"答非所问"变成谜团
      toast('未配置 API Key：这是演示回复。点右上角设置 → 粘贴 DeepSeek Key 并选「云端 AI 陪练」即可真正对话');
    }
    reply = demoReply(text);
    setTimeout(()=>addMsg('bot', reply.en, reply.zh, reply.tip), 350);
    setTimeout(()=>Speech.speak(reply.en,'en-US', finish), 500);
  } else {
    const parts0 = raw=>raw.split(/中文[:：]/);
    const sys = 'You are a friendly English speaking practice partner for Chinese learners. Reply in simple, natural English (2-3 sentences). Then on a NEW LINE write the Chinese translation starting exactly with "中文：". Then ask one short follow-up question to keep the learner talking. Do NOT mention being an AI.';
    try{
      const raw = await llmReply(text, sys);
      const parts = parts0(raw);
      reply = {en:parts[0].trim(), zh:parts[1]?parts[1].trim():'', tip:''};
      addMsg('bot', reply.en, reply.zh, reply.tip);
      Speech.speak(reply.en,'en-US', finish);
    }catch(err){
      addMsg('bot','(网络或 Key 有问题，暂时无法回复)', '请检查网络连接，以及设置里的 DeepSeek Key 是否正确、账户是否有余额。','');
      finish();  // 出错也要恢复监听，别卡住
    }
  }
}

// 陪练静默超时：自动开麦后若 8 秒没有任何有效语音，自动退回待机，
// 避免麦克风一直空开造成"默认我在说话"的错觉和无谓耗电。
let chatSilenceTimer = null;
function clearChatSilence(){ if(chatSilenceTimer){ clearTimeout(chatSilenceTimer); chatSilenceTimer=null; } }

function setupChat(){
  $$('#chatTopic .chip').forEach(c=>{
    c.onclick = ()=>{
      $$('#chatTopic .chip').forEach(x=>x.classList.remove('active'));
      c.classList.add('active'); state.topic = c.dataset.topic;
      const topics={daily:'日常寒暄',travel:'旅行',work:'职场',food:'美食'};
      toast('已切换到「'+topics[state.topic]+'」话题，开口聊聊吧');
    };
  });
  function sendTyped(){
    const v = $('#chatTextInput').value;
    if(!v.trim()) return;
    if(phase==='listening') stopAll();              // 打字发送前先停麦，避免朗读回声
    else if(phase==='busy'){ round++; Speech.cancel(); setPhase('idle'); }
    submitChat(v);
  }
  $('#chatSendBtn').onclick = sendTyped;
  $('#chatTextInput').addEventListener('keydown', e=>{ if(e.key==='Enter') sendTyped(); });

  // 半双工对话状态机：麦克风只在"听"阶段开，AI 思考/朗读时全程关闭，
  // 从根本上斩断"AI 朗读→被麦克风采回→被当成用户说话"的回声环。
  // phase: idle(停) | listening(听用户) | busy(思考+朗读)
  let phase = 'idle';
  let round = 0;                       // 轮次令牌，防止迟到的回调串到新一轮
  const mic = $('#chatMicBtn'), live = $('#liveTranscript'), hint = $('#composeHint');
  const SILENCE_MS = 8000;             // 自动开麦后 8 秒没人说话就退回待机

  function setPhase(p){
    phase = p;
    mic.classList.toggle('listening', p==='listening');
    if(p==='listening') hint.textContent = '正在听…说完停一下我就回复 · 我说话时点麦克风可打断';
    else if(p==='busy') hint.textContent = '思考中… （点麦克风可打断）';
    else hint.textContent = '点击麦克风开始说话 · 说完我会自动继续听';
  }

  function armSilence(myRound){
    clearChatSilence();
    chatSilenceTimer = setTimeout(()=>{
      if(myRound===round && phase==='listening'){
        // 说了第一句后 AI 答完自动开麦，但用户 8 秒没再开口 → 退回待机
        round++;
        Speech.stopListen();
        live.hidden = true; live.textContent='';
        setPhase('idle');
      }
    }, SILENCE_MS);
  }

  function startListening(){
    const myRound = ++round;
    setPhase('listening');
    live.hidden = false;
    live.textContent = '正在听…';
    armSilence(myRound);
    Speech.listen({
      continuous:true, lang:'en-US',
      onLive:(t)=>{
        if(phase!=='listening' || myRound!==round) return;
        live.textContent = t || '正在听…';
        if(t && t.trim()) armSilence(myRound);   // 有人声就重置静默计时
      },
      onFinal:(t)=>{
        if(myRound!==round || phase!=='listening') return;
        clearChatSilence();
        if(!t || !t.trim()){ live.textContent='正在听…'; armSilence(myRound); return; }
        // 关键：拿到一句就立刻停麦，AI 思考/朗读期间麦克风保持关闭
        Speech.stopListen();
        live.textContent=''; live.hidden=true;
        setPhase('busy');
        submitChat(t, ()=>{
          // 朗读结束（或出错）→ 延迟 600ms 自动重新开麦，等扬声器尾音散掉。
          // 这样实现"说完 → AI 答 → 答完继续听"，但朗读期间始终关麦，无回声环。
          if(myRound!==round) return;
          setTimeout(()=>{ if(myRound===round && phase==='busy') startListening(); }, 600);
        });
      }
    });
  }

  function stopAll(){
    round++;                 // 作废所有在途回调
    clearChatSilence();
    Speech.stopListen();
    Speech.cancel();
    live.hidden = true; live.textContent='';
    setPhase('idle');
  }

  mic.onclick = ()=>{
    if(phase==='idle') startListening();
    else if(phase==='listening') stopAll();   // 听的时候点 = 主动结束
    else { stopAll(); startListening(); }     // AI 说话时点 = 打断并立刻开口
  };
}

/* ============================================================
   模块 2：常用语句背诵
   ============================================================ */
function currentPhrases(){ return PHRASE_BANK[state.reciteCat] || []; }
function renderReciteCats(){
  const seg = $('#reciteCats'); seg.innerHTML='';
  Object.keys(PHRASE_BANK).forEach(cat=>{
    const b=document.createElement('button'); b.textContent=cat;
    if(cat===state.reciteCat) b.classList.add('active');
    b.onclick=()=>{ state.reciteCat=cat; state.reciteIdx=0; renderReciteCats(); showPhrase(); };
    seg.appendChild(b);
  });
}
function updateReciteProgress(){
  const list=currentPhrases();
  const known=list.filter((_,i)=>state.mastery[state.reciteCat+'-'+i]).length;
  $('#reciteProgress').textContent=`已掌握 ${known} / ${list.length}`;
}
function showPhrase(){
  const list=currentPhrases(), p=list[state.reciteIdx];
  if(!p) return;
  $('#fcTag').textContent=state.reciteCat;
  $('#fcEn').textContent=p.en;
  $('#fcZh').textContent=p.zh;
  $('#fcNote').textContent=p.note;
  $('#flashcard').classList.remove('flipped');
  $('.fc-back').hidden=true; $('.fc-front').hidden=false;
  $('#fcCounter').textContent=`${state.reciteIdx+1} / ${list.length}`;
  updateReciteProgress();
}
function setupRecite(){
  renderReciteCats();
  const card=$('#flashcard');
  $('#fcFlip').onclick=(e)=>{ e.stopPropagation(); flip(); };
  card.onclick=(e)=>{ if(e.target.closest('button')) return; flip(); };
  function flip(){
    card.classList.toggle('flipped');
    const back=card.classList.contains('flipped');
    $('.fc-front').hidden=back; $('.fc-back').hidden=!back;
  }
  $('#fcSpeak').onclick=(e)=>{ e.stopPropagation(); Speech.speak(currentPhrases()[state.reciteIdx].en,'en-US'); };
  $('#fcPrev').onclick=()=>{ const l=currentPhrases(); state.reciteIdx=(state.reciteIdx-1+l.length)%l.length; showPhrase(); };
  $('#fcNext').onclick=()=>{ const l=currentPhrases(); state.reciteIdx=(state.reciteIdx+1)%l.length; showPhrase(); };
  $('#fcKnown').onclick=()=>{ state.mastery[state.reciteCat+'-'+state.reciteIdx]=true; saveMastery(); toast('👍 已标记为掌握'); next(); };
  $('#fcAgain').onclick=()=>{ state.mastery[state.reciteCat+'-'+state.reciteIdx]=false; saveMastery(); toast('已加入复习，稍后再练'); next(); };
  function next(){ const l=currentPhrases(); state.reciteIdx=(state.reciteIdx+1)%l.length; showPhrase(); }
  $('#fcFollowRead').onclick=()=>{
    const p=currentPhrases()[state.reciteIdx];
    Speech.speak(p.en,'en-US');
    setTimeout(()=>{
      toast('现在轮到你读了…');
      Speech.listen({continuous:false, lang:'en-US', onFinal:(t)=>{
        const target=p.en.toLowerCase().replace(/[^a-z ]/g,'').trim();
        const said=t.toLowerCase().replace(/[^a-z ]/g,'').trim();
        const score=Math.round(similarity(target,said));
        toast(score>=70?`🎉 发音不错！匹配度 ${score}%`:`匹配度 ${score}%，再试一次吧`);
      }});
    }, 1400);
  };
  showPhrase();
}
function saveMastery(){ localStorage.setItem('ot_mastery', JSON.stringify(state.mastery)); }
function similarity(a,b){
  if(!a||!b) return 0;
  const m=a.length,n=b.length, dp=Array.from({length:m+1},()=>new Array(n+1).fill(0));
  for(let i=0;i<=m;i++)dp[i][0]=i; for(let j=0;j<=n;j++)dp[0][j]=j;
  for(let i=1;i<=m;i++)for(let j=1;j<=n;j++)dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
  return Math.max(0,(1-dp[m][n]/Math.max(m,n))*100);
}

/* ============================================================
   模块 3：情景对话
   ============================================================ */
function setupSceneList(){
  const list=$('#sceneList');
  list.innerHTML='<h3 class="scene-title-big">情景对话</h3><p class="scene-sub">选择一个场景，进入角色扮演，把英语真正说出来</p>';
  SCENES.forEach(s=>{
    const c=document.createElement('div'); c.className='scene-card';
    c.innerHTML=`<div class="scene-emoji" style="background:${s.color}">${s.emoji}</div>
      <div class="scene-meta"><h4>${s.title} <span style="font-size:10px;color:var(--muted);font-weight:500">· ${s.level}</span></h4><p>${s.desc}</p></div>
      <div class="scene-go"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></div>`;
    c.onclick=()=>openScene(s);
    list.appendChild(c);
  });
}
function openScene(s){
  state.scene=s; state.sceneStep=0;
  $('#srTitle').textContent=s.title;
  $('#srRole').textContent=s.role;
  $('#sceneRoom').hidden=false;
  $('#sceneScroll').innerHTML='<div class="scene-tip-line">'+s.desc+' · 我会先开口，你用英语回应</div>';
  nextSceneTurn();
}
function nextSceneTurn(){
  const s=state.scene, t=s.turns[state.sceneStep];
  if(!t){ return; }
  if(t.who==='bot'){
    sceneAddMsg('bot', t.text, t.zh);
    Speech.speak(t.text,'en-US');
    state.sceneStep++;
    setTimeout(nextSceneTurn, 100);
  } else {
    // 轮到用户
    state.sceneStep++;
    const hint=document.createElement('div'); hint.className='scene-tip-line'; hint.textContent='💡 '+t.hint;
    $('#sceneScroll').appendChild(hint);
    $('#sceneScroll').scrollTop=$('#sceneScroll').scrollHeight;
    state._sceneExpect=t;
  }
}
function sceneAddMsg(who,text,zh){
  const row=document.createElement('div'); row.className='msg-row '+(who==='me'?'me':'bot');
  const av=document.createElement('div'); av.className='bot-avatar'; av.textContent=who==='me'?'我':'O';
  const bw=document.createElement('div'); bw.className='bubble-wrap';
  const bub=document.createElement('div'); bub.className='msg '+who; bub.textContent=text;
  if(zh){ const z=document.createElement('span'); z.className='msg-zh'; z.textContent=zh; bub.appendChild(z); }
  bw.appendChild(bub);
  if(who==='bot'){
    const sp=document.createElement('button'); sp.className='speak-msg'; sp.textContent='🔊 朗读';
    sp.onclick=()=>Speech.speak(text,'en-US'); bw.appendChild(sp);
  }
  row.appendChild(av); row.appendChild(bw);
  $('#sceneScroll').appendChild(row);
  $('#sceneScroll').scrollTop=$('#sceneScroll').scrollHeight;
}
function submitScene(text){
  text=text.trim(); if(!text) return;
  if(state.sceneStep>=state.scene.turns.length){ return; }
  sceneAddMsg('me',text,'');
  $('#sceneTextInput').value='';
  const exp=state._sceneExpect;
  const good = exp && text.toLowerCase().includes(exp.expect);
  if(good) toast('✅ 表达很到位！');
  setTimeout(()=>{
    if(state.sceneStep<state.scene.turns.length) nextSceneTurn();
    else sceneFinish();
  }, 400);
}
function sceneFinish(){
  const tip=document.createElement('div');
  tip.style.cssText='background:rgba(91,110,245,.08);border-radius:14px;padding:14px;margin:12px 0;font-size:13px;line-height:1.6;color:var(--primary);font-weight:600';
  tip.textContent='🎉 场景完成！'+state.scene.summary;
  $('#sceneScroll').appendChild(tip);
  $('#sceneScroll').scrollTop=$('#sceneScroll').scrollHeight;
  Speech.speak(state.scene.summary.replace('地道表达：','').split('；')[0],'en-US');
}
function setupSceneRoom(){
  $('#sceneBack').onclick=()=>{ Speech.stopListen(); Speech.cancel(); $('#sceneRoom').hidden=true; };
  $('#sceneRestart').onclick=()=>openScene(state.scene);
  $('#sceneSendBtn').onclick=()=>submitScene($('#sceneTextInput').value);
  $('#sceneTextInput').addEventListener('keydown',e=>{ if(e.key==='Enter') submitScene(e.target.value); });
  const mic=$('#sceneMicBtn');
  mic.onclick=()=>{
    mic.classList.add('listening');
    toast('请说出你的回答…');
    Speech.listen({continuous:false,lang:'en-US',onFinal:(t)=>{
      mic.classList.remove('listening');
      $('#sceneTextInput').value=t;
      submitScene(t);
    },onEnd:()=>mic.classList.remove('listening')});
  };
}

/* ============================================================
   模块 4：实时翻译（对话式同传 · 自动识别语种 + 连续监听）
   ============================================================ */
let transListening = false;
let autoSpeak = false;
let ollamaAvailable = false;
let ollamaChecked = false;
async function probeOllama(){
  try{
    const ctrl=new AbortController(); const timer=setTimeout(()=>ctrl.abort(),2500);
    const res=await fetch(state.ollamaUrl.replace(/\/$/,'')+'/api/tags',{signal:ctrl.signal});
    clearTimeout(timer); return res.ok;
  }catch(e){ return false; }
}

// 自动检测语种：含中文字符判为中文，否则判为英文
function detectLang(text){
  return /[\u4e00-\u9fa5]/.test(text) ? 'zh' : 'en';
}
// 词库翻译：整句优先 → 按标点/空格切分逐段翻译，避免子串误匹配（如 this 里的 hi）
function translateSimple(text){
  if(!text) return null;
  const raw = text.trim();
  const key = raw.toLowerCase().replace(/[。！？，,.!?]/g,'').trim();
  if(TRANS_DICT[key]) return TRANS_DICT[key];          // 1) 整句精确匹配
  if(TRANS_DICT[raw.toLowerCase()]) return TRANS_DICT[raw.toLowerCase()];

  // 2) 分句（中英文标点）后逐句整句匹配
  const parts = raw.split(/[。！？!?；;，,]+/).map(s=>s.trim()).filter(Boolean);
  if(parts.length>1){
    const translated = parts.map(p=> translateSimple(p) || p);
    return translated.join(' ');
  }

  // 3) 中文按最长词条贪心切分（词边界，不做子串误匹配）
  if(/[\u4e00-\u9fa5]/.test(raw)){
    let out='', i=0;
    while(i<raw.length){
      let matched=null, len=0;
      for(const k in TRANS_DICT){
        if(/[\u4e00-\u9fa5]/.test(k) && k.length>len && raw.substr(i,k.length)===k){ matched=TRANS_DICT[k]; len=k.length; }
      }
      if(matched){ out += matched+' '; i+=len; }
      else { out += raw[i]; i++; }   // 未收录字保留原文
    }
    return out.trim() || null;
  }

  // 4) 英文按单词边界匹配（用正则 \b 包裹，杜绝 hi 命中 this）
  const words = raw.split(/(\s+)/);
  let hit=0;
  const out = words.map(w=>{
    const clean = w.toLowerCase().replace(/[^a-z']/g,'');
    if(!clean) return w;
    const v = TRANS_DICT[clean];
    if(v){ hit++; return v; }
    return w; // 未收录词保留原文
  }).join('');
  return hit>0 ? out : null;
}

// 本地 Ollama 兜底精翻：把听不懂的长句交给本地模型
async function translateWithOllama(text, to){
  try{
    const url = state.ollamaUrl.replace(/\/$/,'') + '/api/chat';
    const ctrl = new AbortController();
    const timer = setTimeout(()=>ctrl.abort(), 12000);
    const lang = to==='zh' ? 'Chinese' : 'English';
    const res = await fetch(url,{
      method:'POST', headers:{'Content-Type':'application/json'}, signal:ctrl.signal,
      body:JSON.stringify({model:state.ollamaModel, stream:false,
        messages:[
          {role:'system',content:`You are a translator. Translate the user's text into ${lang}. Output ONLY the translation, no explanation, no quotes.`},
          {role:'user',content:text}
        ]})
    });
    clearTimeout(timer);
    if(!res.ok) return null;
    const data = await res.json();
    const t = (data.message?.content||'').trim().replace(/^["']|["']$/g,'');
    return t || null;
  }catch(e){ return null; }
}

// 追加一条翻译记录到对话流
function addTransItem(text, result, from, to, pending=false){
  const ph = $('#transPlaceholder');
  if(ph) ph.remove();
  const item=document.createElement('div'); item.className='tr-item';
  const dirLabel = from==='zh' ? '中文 → English' : 'English → 中文';
  const speakLang = to==='zh' ? 'zh-CN' : 'en-US';
  item.innerHTML=`
    <div class="tr-meta"><span class="tr-dir">${dirLabel}</span><span class="tr-time">${now()}</span></div>
    <div class="tr-orig"></div>
    <div class="tr-divider"></div>
    <div class="tr-result-row"><div class="tr-result ${pending?'tr-pending':''}"></div>
      <button class="tr-speak" aria-label="朗读译文"><svg viewBox="0 0 24 24"><path d="M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7"/></svg></button>
    </div>`;
  item.querySelector('.tr-orig').textContent = text;
  const resEl = item.querySelector('.tr-result');
  resEl.textContent = pending ? '翻译中…' : (result || '（待翻译）');
  const obj = {el:item, resEl, to, _result:result};
  obj.speak = ()=>{ if(obj._result) Speech.speak(obj._result, to==='zh'?'zh-CN':'en-US'); };
  item.querySelector('.tr-speak').onclick = obj.speak;
  $('#transFeed').appendChild(item);
  const feed=$('#transFeed'); feed.scrollTop = feed.scrollHeight;
  return obj;
}

// 实时译文：增量翻译——每收到一段"已确认文字"就追加翻译，译句永久累积保留，绝不清空重来
// 以前的 bug：onLive 每次变化（含临时文字）都整段清空重翻 → 译文全部消失再出现，反复闪烁
let liveSegments=[];          // [{src, dst, pending}] 已确认的文字片段及其译文，只增不减
let liveQueue=[];             // 待翻译队列（按顺序）
let liveWorking=false;
let liveStopped=false;

function paintLiveResult(){
  const resEl=$('#liveResult');
  if(!liveSegments.length){ resEl.textContent='识别中…'; return; }
  // 已翻好的译文直接拼接保留；正在翻/未翻的片段用占位，不覆盖已完成的
  resEl.textContent = liveSegments.map(s=>{
    if(s.dst) return s.dst;
    if(s.pending) return '翻译中…';
    return '…';
  }).join(' ');
}

async function liveTranslateWorker(){
  if(liveWorking) return;
  liveWorking=true;
  try{
    while(liveQueue.length){
      if(liveStopped) break;
      const seg=liveQueue.shift();
      if(!seg || seg.dst){ continue; }
      seg.pending=true; paintLiveResult();
      const from=detectLang(seg.src), to=from==='zh'?'en':'zh';
      const r=await translateFree(seg.src,from,to);
      seg.pending=false;
      seg.dst = r || '[翻译失败]';
      paintLiveResult();
    }
  }finally{ liveWorking=false; }
}

// 收到"已确认的增量文字"：作为一个新片段排队翻译（原文区不在这里动）
function onStableText(chunk){
  if(liveStopped) return;
  const t=(chunk||'').trim(); if(!t) return;
  const seg={src:t, dst:null, pending:false};
  liveSegments.push(seg);
  liveQueue.push(seg);
  paintLiveResult();
  liveTranslateWorker();
}

// 收到"含临时文字的完整文本"：只更新原文显示，不影响已翻好的译文
function renderLiveTranslation(text){
  const bar=$('#liveTransBar');
  if(!text || !text.trim()){ bar.hidden=true; return; }
  bar.hidden=false;
  $('#liveText').textContent = text;
  $('#liveText').classList.add('blink');
  if(!liveSegments.length) $('#liveResult').textContent='识别中…';
}

function resetLive(){
  liveSegments=[]; liveQueue=[]; liveWorking=false; liveStopped=false;
  const r=$('#liveResult'); if(r) r.textContent='';
}

// 自动检测语言并翻译一句（说完一句后固化，用模型精翻替换即时译文）
async function translateAuto(text){
  text=(text||'').trim(); if(!text) return;
  const from = detectLang(text);
  const to = from==='zh' ? 'en' : 'zh';
  const item = addTransItem(text, '', from, to, true);

  // 先立刻填词库即时译文，不让用户等
  const quick = translateSimple(text);
  if(quick){ item.resEl.textContent = quick; item.resEl.classList.remove('tr-pending'); item._result = quick; }

  let result=null, via='';
  // 翻译优先级：用户自配云端Key > 免费在线(MyMemory，默认主力) > 本地Ollama > 词库
  // 只有用户明确选了某引擎时，才用对应的；演示模式下默认走免费在线
  if(state.apiKey && state.engine!=='ollama'){
    const lang = to==='zh'?'Chinese':'English';
    const sys=`Translate the following text into ${lang}. Output only the translation, no explanation.`;
    try{ result=(await llmReply(text, sys)).trim(); via='云端'; }catch(err){}
  }
  if(!result && state.engine!=='ollama'){
    result = await translateFree(text, from, to);
    if(result) via='免费在线';
  }
  if(!result && ollamaAvailable){
    result = await translateWithOllama(text, to);
    if(result) via='本地模型';
  }

  if(result){
    item.resEl.textContent = result;
    item.resEl.classList.remove('tr-pending');
    item._result = result;
    // 标出翻译来源
    if(via){
      const meta=item.querySelector('.tr-meta');
      const badge=document.createElement('span'); badge.className='tr-via'; badge.textContent=via;
      meta.insertBefore(badge, meta.firstChild);
    }
  } else if(!quick){
    item.resEl.textContent='（翻译失败）请检查网络后重试；或到设置里配置云端 API / 本地模型 →';
    item.resEl.classList.remove('tr-pending');
  }
  if(item._result){
    item.speak = ()=>Speech.speak(item._result, to==='zh'?'zh-CN':'en-US');
    if($('#autoSpeakBtn').classList.contains('on')) Speech.speak(item._result, to==='zh'?'zh-CN':'en-US');
  }
}

function setupTranslate(){
  // 自动朗读开关
  $('#autoSpeakBtn').onclick=()=>{
    const b=$('#autoSpeakBtn'); const on=b.classList.toggle('on');
    b.textContent = on ? '🔊 朗读开' : '🔇 朗读关';
    toast(on?'译文将自动朗读':'已关闭自动朗读');
  };

  // 大麦克风：一次开启连续同传，自动识别中英，说完一句翻一句
  const mic=$('#transMicBtn'), label=$('#transMicLabel');
  const setMic=(on)=>{
    transListening=on; mic.classList.toggle('listening',on);
    label.textContent = on ? '正在聆听 · 点击结束' : '开始同传';
  };
  mic.onclick=async()=>{
    if(transListening){
      Speech.stopListen(); setMic(false);
      liveStopped=true;   // 停止翻译队列
      $('#liveTransBar').hidden=true; $('#liveText').classList.remove('blink');
      toast('同传已结束'); return;
    }
    resetLive();   // 新一轮：清空上次的译句，从头累积
    setMic(true);
    // 探测本地 Ollama（用于长句兜底精翻）
    if(!ollamaChecked){
      ollamaAvailable = await probeOllama(); ollamaChecked = true;
    }
    toast(ollamaAvailable ? '同传已开启 · 本地模型兜底精翻' : '同传已开启 · 边听边译');
    // 说话过程中实时显示识别文字+即时译文；说完一句后固化并精翻
    Speech.listen({
      continuous:true, lang:'zh-CN',
      onLive:(t)=>renderLiveTranslation(t),        // 原文显示（临时文字会变，只动原文区）
      onStable:(chunk)=>onStableText(chunk),        // 已确认文字 → 增量翻译，译句永久保留
      onFinal:(t)=>{
        $('#liveTransBar').hidden=true; $('#liveText').classList.remove('blink');
        if(t && t.trim()) translateAuto(t.trim());  // 停下来后生成完整翻译卡片
      }
    });
  };

  // 打字：回车或点发送，同样自动识别方向
  const send=()=>{ const v=$('#transInput').value; if(v.trim()){ translateAuto(v); $('#transInput').value=''; } };
  $('#transSendBtn').onclick=send;
  $('#transInput').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); send(); } });
}

/* ============================================================
   导航 / 设置
   ============================================================ */
const TITLES={chat:'AI 陪练',recite:'常用语句背诵',scene:'情景对话',translate:'实时翻译'};
function setPage(name){
  const leaving = state.page;
  state.page=name;
  $$('.page').forEach(p=>p.classList.toggle('active', p.id==='page-'+name));
  $$('.tab').forEach(t=>t.classList.toggle('active', t.dataset.page===name));
  $('#pageTitle').textContent=TITLES[name];
  // 离开同传页时停止监听并复位按钮
  if(leaving==='translate' && name!=='translate' && transListening){
    Speech.stopListen(); transListening=false;
    liveStopped=true;
    $('#transMicBtn').classList.remove('listening');
    $('#transMicLabel').textContent='开始同传';
    $('#liveTransBar').hidden=true; $('#liveText').classList.remove('blink');
  }
  if(leaving==='chat' && name!=='chat'){ clearChatSilence(); }  // 离开陪练页取消静默计时
  if(name!=='chat' && name!=='translate'){ Speech.stopListen(); }
  if(name!=='scene-room') $('#sceneRoom').hidden=true;
}
function setupNav(){
  $$('.tab').forEach(t=>t.onclick=()=>setPage(t.dataset.page));
  $('#settingsBtn').onclick=openDrawer;
  $('#drawerClose').onclick=closeDrawer;
  $('#drawerMask').onclick=closeDrawer;
}
function openDrawer(){
  $('#settingsDrawer').hidden=false; $('#drawerMask').hidden=false;
  syncSettingsUI();
}
function closeDrawer(){ $('#settingsDrawer').hidden=true; $('#drawerMask').hidden=true; }
function syncSettingsUI(){
  $$('.engine-opt').forEach(b=>b.classList.toggle('active', b.dataset.engine===state.engine));
  $('#providerSel').value=state.provider;
  $('#apiKeyInput').value=state.apiKey;
  $('#ollamaUrl').value=state.ollamaUrl;
  $('#ollamaModel').value=state.ollamaModel;
  $('#rateRange').value=state.rate; $('#rateVal').textContent=state.rate.toFixed(1);
}
function setupSettings(){
  $$('.engine-opt').forEach(b=>{
    b.onclick=()=>{
      state.engine=b.dataset.engine;
      localStorage.setItem('ot_engine',state.engine);
      syncSettingsUI(); refreshEngineChip(); refreshSetupBanner();
      const tips={demo:'已切换到演示模式：仅为固定回复，不是真 AI',
        realtime: state.apiKey ? '已切换到云端 AI 陪练，现在可以真正对话了' : '请在下方粘贴 DeepSeek Key，否则对话仍是演示回复',
        ollama:'已选择本地 Ollama：请确认服务地址与模型名'};
      toast(tips[state.engine]);
    };
  });
  const banner=$('#setupBanner'); if(banner) banner.onclick=()=>openDrawer();
  $('#providerSel').onchange=e=>{ state.provider=e.target.value; localStorage.setItem('ot_provider',state.provider); };
  $('#apiKeyInput').onchange=e=>{ state.apiKey=e.target.value.trim(); localStorage.setItem('ot_key',state.apiKey); refreshSetupBanner(); toast(state.apiKey?'API Key 已保存。记得上方选「云端 AI 陪练」才能用于对话':'API Key 已清除'); };
  $('#ollamaUrl').onchange=e=>{ state.ollamaUrl=e.target.value.trim(); localStorage.setItem('ot_ollama_url',state.ollamaUrl); };
  $('#ollamaModel').onchange=e=>{ state.ollamaModel=e.target.value.trim(); localStorage.setItem('ot_ollama_model',state.ollamaModel); ollamaChecked=false; };
  $('#testOllamaBtn').onclick=async()=>{
    toast('正在测试本地模型…');
    const ok=await probeOllama(); ollamaAvailable=ok; ollamaChecked=true;
    toast(ok?'✅ 本地 Ollama 已连接，可作翻译备选':'❌ 未连接：请确认 Ollama 已启动且地址正确');
  };
  $('#rateRange').oninput=e=>{ state.rate=parseFloat(e.target.value); $('#rateVal').textContent=state.rate.toFixed(1); localStorage.setItem('ot_rate',state.rate); };
  setupAudioTest();
}

/* ---------- 语音自检（麦克风 / 识别 / 朗读） ---------- */
function setupAudioTest(){
  const out=$('#audioTestResult');
  const show=(html)=>{ if(out){ out.innerHTML=html; out.hidden=false; } };
  const micBtn=$('#testMicBtn'), asrBtn=$('#testAsrBtn'), ttsBtn=$('#testTtsBtn');

  if(micBtn) micBtn.onclick=async()=>{
    show('正在请求麦克风权限…');
    try{
      const s=await navigator.mediaDevices.getUserMedia({audio:true});
      s.getTracks().forEach(t=>t.stop());
      show('✅ 麦克风正常，可以录音');
    }catch(e){ show('❌ 麦克风不可用：'+(e.message||e.name)); }
  };

  if(ttsBtn) ttsBtn.onclick=()=>{
    let diag='';
    try{ diag = window.NativeTTS && NativeTTS.diagnose ? NativeTTS.diagnose() : '浏览器模式（无原生语音桥）'; }catch(e){ diag='诊断读取失败：'+e.message; }
    show('朗读引擎：<b>'+diag+'</b><br>正在试读一句英文…');
    try{
      Speech.speak('Hello, this is a voice test. 你能听到我吗？','en-US');
      setTimeout(()=>{ show('朗读引擎：<b>'+diag+'</b><br>如果刚才没出声，请把上面这行诊断文字发给我。'); }, 1800);
    }catch(e){ show('朗读调用失败：'+(e.message||e)); }
  };

  if(asrBtn) asrBtn.onclick=()=>{
    show('请对着手机说一句中文或英文…');
    let got=false;
    try{
      Speech.listen({continuous:false,
        onFinal:(text)=>{ got=true; show('✅ 识别到：'+(text||'（空）')); },
        onEnd:()=>{ if(!got) setTimeout(()=>{ if(!got) show('❌ 没识别到内容：请确认已允许麦克风权限、且离线模型已下载'); }, 800); }});
    }catch(e){ show('识别启动失败：'+(e.message||e)); }
  };
}

/* ---------- 启动 ---------- */
function init(){
  refreshEngineChip(); refreshSetupBanner();
  setupNav(); setupChat(); setupRecite(); setupSceneList(); setupSceneRoom(); setupTranslate(); setupSettings();
  // 预加载语音列表（部分浏览器需要用户交互后才加载）
  if(Speech.synth) Speech.synth.onvoiceschanged = ()=>{};
}
document.addEventListener('DOMContentLoaded', init);
