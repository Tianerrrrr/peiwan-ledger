// 数据存在哪里：这一个文件说了算。
// 现在（试用版）存在这台设备的浏览器里（localStorage），只有在这台设备、这个浏览器里能看到。
// 以后接云端数据库时，只需要改这个文件里的 load / save，其他代码不用动。

const Store = {
  KEY: 'club-ledger-v1',
  raw: null, // 这个标签页最后一次读到或存下的内容，用来发现别的标签页有没有改过

  load() {
    const raw = localStorage.getItem(this.KEY);
    this.raw = raw;
    try {
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error('读取数据失败', e);
      this.keepDamaged(raw);
      return null;
    }
  },

  // 数据坏了读不出来时，把原始内容挪到另一个位置留着，不然会被示例数据盖掉。
  // 先删后存是因为空间可能不够放两份；万一没存成就放回原处并报错，绝不丢掉。
  keepDamaged(raw) {
    localStorage.removeItem(this.KEY);
    try {
      localStorage.setItem(`${this.KEY}-damaged-${Date.now()}`, raw);
    } catch (e) {
      localStorage.setItem(this.KEY, raw);
      throw e;
    }
  },
  damagedKeys() {
    return Object.keys(localStorage).filter((k) => k.startsWith(this.KEY + '-damaged-')).sort();
  },

  save(state) {
    const raw = JSON.stringify(state);
    localStorage.setItem(this.KEY, raw);
    this.raw = raw;
  },

  changedElsewhere() {
    const raw = localStorage.getItem(this.KEY);
    return raw !== null && raw !== this.raw;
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
