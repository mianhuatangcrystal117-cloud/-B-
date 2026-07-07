App({
  onLaunch: function () {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力')
    } else {
      wx.cloud.init({
        env: 'cloud1-d3gn5toks019cecfa',
        traceUser: true
      })
    }

    this.globalData.db = wx.cloud.database()
    this.loadLocalSettings()
    this.initData()
  },

  loadLocalSettings: function () {
    try {
      var settings = wx.getStorageSync('notificationSettings')
      if (settings) this.globalData.notificationSettings = settings
      var userInfo = wx.getStorageSync('userInfo')
      if (userInfo) this.globalData.userInfo = userInfo
    } catch (e) {}
  },

  saveSettings: function () {
    try {
      wx.setStorageSync('notificationSettings', this.globalData.notificationSettings)
      wx.setStorageSync('userInfo', this.globalData.userInfo)
    } catch (e) {}
  },

  initData: function () {
    var self = this
    var storage = require('./utils/storage')
    var list = storage.getFollowList()
    self.globalData.vtbList = list
    self.globalData.liveVtbs = list.filter(function(v) { return v.isLive })
    self.globalData.ready = true
    self.globalData.version++

    setTimeout(function() { self.refreshAll() }, 500)
    self._refreshTimer = setInterval(function() {
      try { self.refreshAll() } catch (e) {}
    }, 60000)
  },

  refreshAll: function () {
    var self = this
    try {
      var liveStatus = require('./utils/live-status')
      return liveStatus.loadAllStatus(true).then(function(list) {
        self.globalData.vtbList = list
        self.globalData.liveVtbs = liveStatus.getLiveVtbs(list)
        self.globalData.version++
        return list
      }).catch(function() { return self.globalData.vtbList })
    } catch (e) {
      return Promise.resolve(self.globalData.vtbList)
    }
  },

  getList: function () {
    return this.globalData.vtbList || []
  },

  getLive: function () {
    return this.globalData.liveVtbs || []
  },

  notifyChanged: function () {
    this.globalData.version++
    this.refreshAll()
  },

  globalData: {
    userInfo: null,
    db: null,
    ready: false,
    version: 0,
    vtbList: [],
    liveVtbs: [],
    notificationSettings: {
      dynamicNotify: true,
      videoNotify: true,
      liveNotify: true,
      quietStart: '23:00',
      quietEnd: '08:00'
    }
  }
})
