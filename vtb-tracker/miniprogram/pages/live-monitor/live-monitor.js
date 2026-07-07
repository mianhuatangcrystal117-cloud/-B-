var biliAPI = require('../../utils/bilibili-api')

Page({
  data: {
    liveList: [],
    liveDynamics: []
  },

  formatOnline: function(num) {
    if (!num || num <= 0) return ''
    if (num >= 10000) return (num / 10000).toFixed(1) + '万'
    return String(num)
  },

  onLoad: function() {
    this.syncFromApp()
  },

  onShow: function() {
    if (this.data.liveList.length === 0) {
      this.syncFromApp()
    }
  },

  syncFromApp: function() {
    var app = getApp()
    this._ver = app.globalData.version
    var list = app.getList()
    var sorted = list.slice().sort(function(a, b) {
      if (a.isLive && !b.isLive) return -1
      if (!a.isLive && b.isLive) return 1
      return (b.online || 0) - (a.online || 0)
    })
    this.setData({ liveList: sorted })
    var liveVtbs = app.getLive()
    if (liveVtbs.length > 0) {
      this.loadLiveDynamics(liveVtbs)
    } else {
      this.setData({ liveDynamics: [] })
    }
  },

  onPullDownRefresh: function() {
    var self = this
    getApp().refreshAll().then(function() {
      self.syncFromApp()
      self.setData({ liveList: self.data.liveList }, function() {
        wx.stopPullDownRefresh()
      })
    })
  },

  loadLiveDynamics: function(liveVtbs) {
    var self = this
    var liveDynamics = []
    var CONCURRENCY = 3
    var i = 0

    function next() {
      if (i >= liveVtbs.length) {
        self.setData({ liveDynamics: liveDynamics })
        return
      }
      var batch = liveVtbs.slice(i, i + CONCURRENCY)
      i += CONCURRENCY
      var promises = batch.map(function(vtb) {
        return biliAPI.getDynamicList(vtb.biliUid).catch(function() { return null })
      })
      Promise.all(promises).then(function(results) {
        results.forEach(function(result) {
          if (result && result.items && result.items.length > 0) {
            var item = result.items[0]
            var modules = item.modules || {}
            var author = modules.module_author || {}
            var dynamic = modules.module_dynamic || {}
            var desc = dynamic.desc || {}
            var major = dynamic.major || {}
            var tag = modules.module_tag || {}
            var text = ''
            if (desc.rich_text_nodes && desc.rich_text_nodes.length > 0) {
              text = desc.rich_text_nodes.map(function(n) { return n.text || '' }).join('')
            } else if (desc.text) {
              text = desc.text
            }
            if (major.opus && major.opus.summary) {
              text = major.opus.summary.text || text
            }
            liveDynamics.push({
              id: item.id_str,
              authorName: author.name || '',
              authorFace: author.face ? author.face.replace('http://', 'https://') : '',
              authorMid: author.mid || 0,
              text: text,
              pubTime: author.pub_time || '',
              isPinned: tag.text === '置顶'
            })
          }
        })
        next()
      })
    }
    next()
  },

  onLiveTap: function(e) {
    var roomId = e.currentTarget.dataset.roomid
    if (roomId) {
      wx.navigateTo({
        url: 'plugin-private://wx2b03c6e691cd7370/pages/live-player-plugin?room_id=' + roomId
      })
    }
  },

  onVtbTap: function(e) {
    var mid = e.currentTarget.dataset.mid
    wx.navigateTo({ url: '../vtb-detail/vtb-detail?mid=' + mid })
  },

  goToSearch: function() {
    wx.navigateTo({ url: '../search/search' })
  }
})
