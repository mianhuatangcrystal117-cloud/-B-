const storage = require('../../utils/storage')
const biliAPI = require('../../utils/bilibili-api')

Page({
  data: {
    vtbList: [],
    loading: false,
    syncProgress: '',
    selectMode: false,
    candidateList: []
  },

  onShow() {
    if (this.data.vtbList.length === 0) {
      var app = getApp()
      this._ver = app.globalData.version
      this.setData({ vtbList: app.getList() })
    }
  },

  loadVtbList() {
    this.setData({ vtbList: getApp().getList() })
  },

  onPullDownRefresh() {
    var self = this
    getApp().refreshAll().then(function() {
      self._ver = getApp().globalData.version
      self.setData({ vtbList: getApp().getList() }, function() {
        wx.stopPullDownRefresh()
      })
    })
  },

  onHide() {
    this.stopListening()
  },

  onUnload() {
    this.stopListening()
  },

  startListening() {
    var self = this
    var app = getApp()
    self._lastChanged = app.globalData.followListChanged || 0
    self._listenTimer = setInterval(function() {
      var current = app.globalData.followListChanged || 0
      if (current > self._lastChanged) {
        self._lastChanged = current
        if (!self._updating) {
          self._updating = true
          self.setData({ vtbList: app.getVtbList() }, function() {
            self._updating = false
          })
        }
      }
    }, 5000)
  },

  stopListening() {
    if (this._listenTimer) {
      clearInterval(this._listenTimer)
      this._listenTimer = null
    }
  },

  loadVtbList() {
    var app = getApp()
    this.setData({ vtbList: app.getVtbList() })
  },

  loadVtbList() {
    const vtbList = storage.getFollowList()
    this.setData({ vtbList })
  },

  onVtbTap(e) {
    const vtb = e.currentTarget.dataset.vtb
    wx.navigateTo({ url: `../vtb-detail/vtb-detail?mid=${vtb.biliUid}` })
  },

  onRemoveVtb(e) {
    const vtb = e.currentTarget.dataset.vtb
    wx.showModal({
      title: '取消关注',
      content: `确定要取消关注 ${vtb.name} 吗？`,
      success: (res) => {
        if (res.confirm) {
          storage.removeFollow(vtb.biliUid)
          this.loadVtbList()
          wx.showToast({ title: '已取消关注', icon: 'success' })
        }
      }
    })
  },

  onSyncFollows() {
    const userInfo = storage.getUserInfo()
    if (!userInfo || !userInfo.sessdata) {
      wx.showModal({
        title: '未登录',
        content: '请先登录B站账号以同步关注列表',
        confirmText: '去登录',
        success: (res) => {
          if (res.confirm) wx.navigateTo({ url: '../auth/auth' })
        }
      })
      return
    }
    wx.showModal({
      title: '同步方式',
      content: '是否只同步虚拟主播分区的用户？',
      confirmText: '智能过滤',
      cancelText: '全部同步',
      success: (res) => {
        this.setData({ loading: true })
        if (res.confirm) {
          this.doSyncWithFilter()
        } else {
          this.doSyncAll()
        }
      }
    })
  },

  VTB_KEYWORDS: ['虚拟', 'vtuber', 'vup', 'vtb', 'vocaloid', '虚拟歌姬', '虚拟主播', 'hololive', '彩虹社', 'nijisanji', '星律动', '虚研学园'],
  VTB_AREA_IDS: [744, 745, 746, 851, 371, 789, 1049],

  isVTBByKeyword(follow) {
    const sign = (follow.sign || '').toLowerCase()
    const name = (follow.uname || '').toLowerCase()
    return this.VTB_KEYWORDS.some(kw => sign.includes(kw) || name.includes(kw))
  },

  getVTBCache() {
    try { return wx.getStorageSync('vtbCache') || {} } catch (e) { return {} }
  },

  setVTBCache(cache) {
    try { wx.setStorageSync('vtbCache', cache) } catch (e) {}
  },

  async doSyncWithFilter() {
    try {
      const navInfo = await biliAPI.getNavInfo()
      const mid = navInfo.mid
      let allFollows = []
      let pn = 1
      let hasMore = true

      while (hasMore) {
        this.setData({ syncProgress: `获取关注列表第${pn}页...` })
        const result = await biliAPI.getFollowings(mid, pn, 50)
        if (result && result.list) {
          allFollows = allFollows.concat(result.list)
          hasMore = result.list.length === 50
          pn++
        } else {
          hasMore = false
        }
      }

      const cache = this.getVTBCache()
      const keywordMatches = []
      const needCheck = []

      allFollows.forEach(f => {
        const sid = String(f.mid)
        if (cache[sid] !== undefined) {
          if (cache[sid]) keywordMatches.push({ ...f, ...cache[sid] })
        } else if (this.isVTBByKeyword(f)) {
          keywordMatches.push(f)
          cache[sid] = { verified: false }
        } else {
          needCheck.push(f)
        }
      })

      this.setData({ syncProgress: `关键词匹配${keywordMatches.length}人，待验证${needCheck.length}人...` })

      const DELAY = 2000
      let verified = 0
      for (const f of needCheck) {
        this.setData({ syncProgress: `验证中 ${verified}/${needCheck.length} (VTB:${keywordMatches.length})` })
        try {
          const info = await biliAPI.getUserInfo(f.mid)
          if (info && info.live_room) {
            const areaId = parseInt(info.live_room.area_id || 0)
            const parentAreaId = parseInt(info.live_room.parent_area_id || 0)
            if (this.VTB_AREA_IDS.includes(areaId) || this.VTB_AREA_IDS.includes(parentAreaId)) {
              const vtbData = { roomId: info.live_room.roomid || 0, areaId, areaName: info.live_room.area_name || '' }
              keywordMatches.push({ ...f, ...vtbData })
              cache[String(f.mid)] = vtbData
            } else {
              cache[String(f.mid)] = null
            }
          } else {
            cache[String(f.mid)] = null
          }
        } catch (e) {
          if (e.message && e.message.includes('频繁')) {
            wx.showToast({ title: '请求频繁，已暂停验证，保存已有结果', icon: 'none', duration: 3000 })
            break
          }
          cache[String(f.mid)] = null
        }
        verified++
        await new Promise(resolve => setTimeout(resolve, DELAY))
      }

      this.setVTBCache(cache)

      this.setData({ syncProgress: '保存中...' })
      const existingList = storage.getFollowList()
      const existingIds = new Set(existingList.map(v => String(v.biliUid)))
      let addedCount = 0

      for (const follow of keywordMatches) {
        if (!existingIds.has(String(follow.mid))) {
          await storage.addFollowWithInfo({
            biliUid: follow.mid,
            name: follow.uname,
            face: follow.face,
            roomId: follow.roomId || 0,
            isLive: false,
            areaName: follow.areaName || ''
          })
          addedCount++
        }
      }

      this.loadVtbList()
      wx.showToast({
        title: `共${allFollows.length}人，VTB${keywordMatches.length}人，新增${addedCount}个`,
        icon: 'success',
        duration: 3000
      })
    } catch (err) {
      console.error('同步关注列表失败:', err)
      wx.showToast({ title: '同步失败: ' + (err.message || ''), icon: 'none' })
    } finally {
      this.setData({ loading: false, syncProgress: '' })
    }
  },

  async doSyncAll() {
    try {
      const navInfo = await biliAPI.getNavInfo()
      const mid = navInfo.mid
      let allFollows = []
      let pn = 1
      let hasMore = true

      while (hasMore) {
        this.setData({ syncProgress: `获取关注列表第${pn}页...` })
        const result = await biliAPI.getFollowings(mid, pn, 50)
        if (result && result.list) {
          allFollows = allFollows.concat(result.list)
          hasMore = result.list.length === 50
          pn++
        } else {
          hasMore = false
        }
      }

      const existingList = storage.getFollowList()
      const existingIds = new Set(existingList.map(v => String(v.biliUid)))
      const candidates = allFollows
        .filter(f => !existingIds.has(String(f.mid)))
        .map(f => ({
          mid: f.mid,
          uname: f.uname,
          face: f.face,
          sign: f.sign || '',
          selected: false
        }))

      this.setData({
        selectMode: true,
        candidateList: candidates,
        loading: false,
        syncProgress: ''
      })

      wx.showToast({ title: `找到${candidates.length}个新用户，请勾选VTB`, icon: 'none', duration: 3000 })
    } catch (err) {
      console.error('同步关注列表失败:', err)
      wx.showToast({ title: '同步失败: ' + (err.message || ''), icon: 'none' })
      this.setData({ loading: false, syncProgress: '' })
    }
  },

  onToggleSelect(e) {
    const idx = e.currentTarget.dataset.idx
    const key = `candidateList[${idx}].selected`
    this.setData({ [key]: !this.data.candidateList[idx].selected })
  },

  onSelectAll() {
    const list = this.data.candidateList.map(f => ({ ...f, selected: true }))
    this.setData({ candidateList: list })
  },

  onDeselectAll() {
    const list = this.data.candidateList.map(f => ({ ...f, selected: false }))
    this.setData({ candidateList: list })
  },

  async onConfirmSelect() {
    const selected = this.data.candidateList.filter(f => f.selected)
    if (selected.length === 0) {
      wx.showToast({ title: '请至少选择一个用户', icon: 'none' })
      return
    }

    let addedCount = 0
    for (let i = 0; i < selected.length; i++) {
      const f = selected[i]
      const exists = storage.getFollowList().find(v => v.biliUid === f.mid)
      if (!exists) {
        storage.addFollow({
          biliUid: f.mid,
          name: f.uname,
          face: f.face,
          roomId: 0,
          isLive: false
        })
        addedCount++
      }
    }

    this.setData({ selectMode: false, candidateList: [] })
    this.loadVtbList()
    wx.showToast({ title: `已添加${addedCount}个`, icon: 'success' })
  },

  onCancelSelect() {
    this.setData({ selectMode: false, candidateList: [] })
  },

  goToSearch() {
    wx.navigateTo({ url: '../search/search' })
  },

  goToAuth() {
    wx.navigateTo({ url: '../auth/auth' })
  },

  onClearAll() {
    wx.showModal({
      title: '清空列表',
      content: `确定要清空所有 ${this.data.vtbList.length} 位虚拟主播吗？`,
      confirmColor: '#ff4757',
      success: (res) => {
        if (res.confirm) {
          storage.setFollowList([])
          this.loadVtbList()
          wx.showToast({ title: '已清空', icon: 'success' })
        }
      }
    })
  },

  onSyncRoomIds() {
    this.onSyncRoomIdsSync(false)
  },

  onSyncRoomIdsForce() {
    this.onSyncRoomIdsSync(true)
  },

  async onSyncRoomIdsSync(forceAll) {
    const vtbList = storage.getFollowList()
    let needSync
    if (forceAll === true) {
      needSync = vtbList
      wx.showModal({
        title: '强制刷新',
        content: `将重新获取所有 ${vtbList.length} 位VTB的直播间信息，确定继续？`,
        success: (res) => {
          if (res.confirm) this.doSyncRoomIds(vtbList)
        }
      })
      return
    } else {
      needSync = vtbList.filter(v => !v.roomId || v.roomId === 0)
      if (needSync.length === 0) {
        wx.showToast({ title: '所有VTB已有直播间信息', icon: 'none' })
        return
      }
    }
    this.doSyncRoomIds(needSync)
  },

  async doSyncRoomIds(needSync) {
    const vtbList = storage.getFollowList()
    this.setData({ loading: true, syncProgress: '补全直播间信息...' })
    let updated = 0

    for (let i = 0; i < needSync.length; i++) {
      this.setData({ syncProgress: `补全中 ${i + 1}/${needSync.length}...` })
      try {
        const info = await biliAPI.getUserInfo(needSync[i].biliUid)
        if (info && info.live_room) {
          const idx = vtbList.findIndex(v => v.biliUid === needSync[i].biliUid)
          if (idx >= 0) {
            vtbList[idx].roomId = info.live_room.roomid || 0
            updated++
          }
        }
      } catch (e) {
        if (e.message && e.message.includes('频繁')) {
          wx.showToast({ title: '请求频繁，已暂停', icon: 'none' })
          break
        }
      }
      await new Promise(r => setTimeout(r, 1500))
    }

    storage.setFollowList(vtbList)
    storage.clearLiveCache()
    this.loadVtbList()
    this.setData({ loading: false, syncProgress: '' })
    wx.showToast({ title: `已补全${updated}个`, icon: 'success' })
  }
})
