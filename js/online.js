// Loaded only by the static site. No calls to localhost until a user opts in.
const endpoint='http://127.0.0.1:4322';
export function startOffice({show,offline}) {
  const el=id=>document.getElementById(id);
  const panel=el('pairPanel');
  const status=el('pairStatus');
  let token='',expires=0,version=0,timer,reading=false;
  async function request(path,auth,method='GET') {
    const res=await fetch(endpoint+path,{
      method,headers:{Authorization:auth},credentials:'omit',cache:'no-store',
      referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(5000)
    });
    if (!res.ok) throw Object.assign(Error('Connector unavailable'),{status:res.status});
    return res.json();
  }
  function setMessage(msg) {
    status.textContent=msg;
    status.hidden=!msg;
  }
  function reset(message='') {
    version++;
    token='';
    clearTimeout(timer);
    el('demoTab').classList.add('is-on');
    el('officeTab').classList.remove('is-on');
    el('officeExit').hidden=true;
    setMessage(message);
  }
  async function poll() {
    if (reading || !token) return;
    clearTimeout(timer);
    const run=version;
    reading=true;
    try {
      const view=await request('/office','Bearer '+token);
      if (run!==version) return;
      show(view);
      setMessage('');
    } catch(err) {
      if (run!==version) return;
      if (err.status===401 || Date.now()>=expires) {
        reset();
        try { sessionStorage.removeItem('officePair'); } catch {}
        location.reload();
        return;
      }
      offline();
      setMessage('連接器沒有回應。請確認它仍在執行，畫面會自動重試。');
    } finally {
      reading=false;
      if (token) timer=setTimeout(poll,document.hidden?10000:2000);
    }
  }
  function activate(data) {
    version++;
    token=data.token;
    expires=data.expires;
    panel.hidden=true;
    el('pinInput').value='';
    el('demoTab').classList.remove('is-on');
    el('officeTab').classList.add('is-on');
    el('officeExit').hidden=false;
    setMessage('正在讀取這台電腦的狀態…');
    poll();
  }
  async function leave() {
    if (!token) { panel.hidden=true;reset();return; }
    const old=token;
    reset();
    try { sessionStorage.removeItem('officePair'); } catch {}
    try { await request('/disconnect','Bearer '+old,'POST'); } catch { /* Local revocation is also available. */ }
    location.reload();
  }
  el('officeExit').onclick=leave;
  el('demoTab').onclick=leave;
  el('officeTab').onclick=()=>{
    if (token) {poll();return;}
    panel.hidden=!panel.hidden;
    if (!panel.hidden) el('pinInput').focus();
  };
  el('pairForm').onsubmit=async ev=>{
    ev.preventDefault();
    const pin=el('pinInput').value.trim().replace(/[ -]/g,'').toUpperCase();
    if (!/^[0-9A-F]{12}$/.test(pin)) return setMessage('請貼上連接器顯示的 12 碼。');
    const run=++version;
    el('pairSubmit').disabled=true;
    setMessage('正在配對，若瀏覽器詢問是否允許連接本機，請確認網址後允許。');
    try {
      const data=await request('/pair','Pair '+pin,'POST');
      if (run!==version) {
        await request('/disconnect','Bearer '+data.token,'POST');
        return;
      }
      try { sessionStorage.setItem('officePair',JSON.stringify(data)); } catch {}
      activate(data);
    } catch(err) {
      if (run===version) setMessage(err.status===401?'配對碼不正確，請再確認。':
        err.status===410?'配對碼失效，請回連接器重新產生。':
        '連不到這台電腦。請確認連接器已啟動、授權的網站來源與目前網址相符，並允許瀏覽器存取本機網路。');
    } finally { el('pairSubmit').disabled=false; }
  };
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) poll();});
  try {
    const saved=JSON.parse(sessionStorage.getItem('officePair'));
    if (saved?.expires>Date.now() && saved.token) activate(saved);
    else sessionStorage.removeItem('officePair');
  } catch {}
}
