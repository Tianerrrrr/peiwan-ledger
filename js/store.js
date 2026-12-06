// 数据存在哪里：这一个文件说了算。
// 现在（试用版）存在这台设备的浏览器里（localStorage），只有在这台设备、这个浏览器里能看到。
// 以后接云端数据库时，只需要改这个文件里的 load / save，其他代码不用动。

const Store = {
  KEY: 'club-ledger-v1',

  load() {
    try {
      const raw = localStorage.getItem(this.KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error('读取数据失败', e);
      return null;
    }
  },

  save(state) {
    localStorage.setItem(this.KEY, JSON.stringify(state));
  },

  clear() {
    localStorage.removeItem(this.KEY);
  },

  // 当前登录的身份（只记在这个浏览器里）
  loadUser() {
    try { return JSON.parse(localStorage.getItem(this.KEY + '-user')); } catch (e) { return null; }
  },
  saveUser(u) {
    if (u) localStorage.setItem(this.KEY + '-user', JSON.stringify(u));
    else localStorage.removeItem(this.KEY + '-user');
  },
};
