const biliAPI = require('../../utils/bilibili-api')

Page({
  data: {
    tabMode: 'all',
    dynamics: [],
    loading: false,
    hasMore: true,
    offset: '',
    currentVtb: null,
    vtbList: [],
    showVtbPicker: false,
    liveVtbs: [],
    error: null
  },

  onLoad() {
    this.syncFromApp()
  },

  onShow() {
    if (this.data.vtbList.length === 0) {
      var app = getApp()
      this._ver = app.globalData.version
      var list = app.getList()
      this.setData({ vtbList: list, liveVtbs: app.getLive(), currentVtb: list[0] || null })
    }
    if (this.data.vtbList.length > 0 && this.data.dynamics.length === 0) {
      this.loadDynamics(true)
    }
  },

  syncFromApp() {
    var app = getApp()
    this._ver = app.globalData.version
    var list = app.getList()
    this.setData({ vtbList: list, liveVtbs: app.getLive(), currentVtb: list[0] || null })
  },

  onPullDownRefresh() {
    var self = this
    getApp().refreshAll().then(function() {
      self.syncFromApp()
      self.setData({ vtbList: self.data.vtbList, liveVtbs: self.data.liveVtbs }, function() {
        wx.stopPullDownRefresh()
      })
    })
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) {
      this.loadDynamics(false)
    }
  },

  async loadDynamics(isRefresh) {
    if (this.data.loading) return
    this.setData({ loading: true, error: null })

    try {
      if (this.data.tabMode === 'all') {
        await this.loadAllDynamics(isRefresh)
      } else {
        await this.loadSingleVtbDynamics(isRefresh)
      }
    } catch (err) {
      console.error('加载动态失败:', err)
      this.setData({ error: '加载失败，下拉刷新重试' })
    } finally {
      this.setData({ loading: false })
    }
  },

  async loadAllDynamics(isRefresh) {
    const vtbList = this.data.vtbList
    if (vtbList.length === 0) return

    const nonLiveVtbs = vtbList.filter(v => !v.isLive)

    const allDynamics = []
    const MAX_FETCH = isRefresh ? 10 : 5
    const fetchList = nonLiveVtbs.slice(0, MAX_FETCH)

    const CONCURRENCY = 3
    for (let i = 0; i < fetchList.length; i += CONCURRENCY) {
      const batch = fetchList.slice(i, i + CONCURRENCY)
      const results = await Promise.all(batch.map(vtb =>
        biliAPI.getDynamicList(vtb.biliUid).catch(e => {
          console.warn(`获取 ${vtb.name} 动态失败:`, e)
          return null
        })
      ))
      results.forEach(result => {
        if (result && result.items) {
          this.extractLiveStatus(result.items)
          result.items.forEach(item => {
            const formatted = this.formatDynamic(item)
            if (formatted) allDynamics.push(formatted)
          })
        }
      })
    }

    allDynamics.sort((a, b) => b.pubTs - a.pubTs)

    this.setData({
      dynamics: isRefresh ? allDynamics : [...this.data.dynamics, ...allDynamics],
      hasMore: false
    })
  },

  extractLiveStatus(items) {
    var app = getApp()
    var changed = false
    var vtbList = app.globalData.vtbList
    var vtbMap = {}
    for (var j = 0; j < vtbList.length; j++) {
      vtbMap[String(vtbList[j].biliUid)] = vtbList[j]
    }

    for (var i = 0; i < items.length; i++) {
      var item = items[i]
      if (!item.modules) continue
      var author = item.modules.module_author || {}
      var dynamic = item.modules.module_dynamic || {}
      var major = dynamic.major || {}
      var mid = String(author.mid || 0)

      var isLive = major.type === 'MAJOR_TYPE_LIVE_RCMD' || item.type === 'DYNAMIC_TYPE_LIVE_RCMD'
      if (isLive && mid > 0 && vtbMap[mid]) {
        var vtb = vtbMap[mid]
        if (!vtb.isLive) {
          var liveInfo = null
          try {
            if (major.live_rcmd && major.live_rcmd.content) {
              liveInfo = JSON.parse(major.live_rcmd.content)
            }
          } catch (e) {}
          vtb.isLive = true
          vtb.title = liveInfo ? liveInfo.title || '' : ''
          vtb.cover = liveInfo ? liveInfo.cover || '' : ''
          vtb.online = liveInfo ? liveInfo.online || 0 : 0
          if (liveInfo && liveInfo.room_id) vtb.roomId = liveInfo.room_id
          changed = true
        }
      }
    }

    if (changed) {
      app.globalData.liveVtbs = vtbList.filter(function(v) { return v.isLive })
      app.globalData.version++
    }
  },

  async loadSingleVtbDynamics(isRefresh) {
    if (!this.data.currentVtb) return

    const result = await biliAPI.getDynamicList(
      this.data.currentVtb.biliUid,
      isRefresh ? '' : this.data.offset
    )

    if (result && result.items) {
      const newDynamics = result.items.map(item => this.formatDynamic(item)).filter(Boolean)
      this.setData({
        dynamics: isRefresh ? newDynamics : [...this.data.dynamics, ...newDynamics],
        offset: result.offset || '',
        hasMore: !!result.has_more
      })
    }
  },

  formatDynamic(item) {
    if (!item || !item.modules) return null
    const modules = item.modules
    const author = modules.module_author || {}
    const dynamic = modules.module_dynamic || {}
    const desc = dynamic.desc || {}
    const major = dynamic.major || {}
    const topic = dynamic.topic || null
    const tag = modules.module_tag || {}

    const type = this.parseType(item.type, major)
    const images = this.extractImages(major)
    const video = this.extractVideo(major)
    const forward = this.extractForward(item)
    const liveInfo = this.extractLive(major)
    const isPinned = tag.text === '置顶'

    let isLiveNow = false
    if (liveInfo && author.mid) {
      const app = getApp()
      const vtbList = app.getList()
      for (var i = 0; i < vtbList.length; i++) {
        if (vtbList[i].biliUid === author.mid && vtbList[i].isLive) {
          isLiveNow = true
          break
        }
      }
    }

    let text = desc.text || ''
    if (!text && desc.rich_text_nodes) {
      text = desc.rich_text_nodes.map(n => n.text || '').join('')
    }
    if (!text && major.opus) {
      if (major.opus.summary) {
        text = major.opus.summary.text || ''
        if (!text && major.opus.summary.rich_text_nodes) {
          text = major.opus.summary.rich_text_nodes.map(n => n.text || '').join('')
        }
      }
      if (!text && major.opus.title) {
        text = major.opus.title
      }
    }
    if (!text && major.archive) {
      text = major.archive.desc || major.archive.title || ''
    }

    if (!text) {
      console.log('动态无文字:', item.id_str, 'desc:', JSON.stringify(desc).substring(0, 200))
    }

    return {
      id: item.id_str,
      type,
      authorName: author.name || '',
      authorFace: author.face ? author.face.replace('http://', 'https://') : '',
      authorMid: author.mid || 0,
      pubTime: author.pub_ts ? this.formatPubTime(author.pub_ts) : '',
      pubTs: author.pub_ts || 0,
      text,
      images,
      imageGridType: this.getImageGridType(images.length),
      video,
      forward,
      liveInfo,
      isLiveNow,
      isPinned,
      topic: topic ? topic.name : '',
      like: dynamic.stat ? dynamic.stat.like : 0,
      comment: dynamic.stat ? dynamic.stat.comment : 0,
      repost: dynamic.stat ? dynamic.stat.repost : 0
    }
  },

  parseType(type, major) {
    if (major && major.type) {
      const map = {
        'MAJOR_TYPE_DRAW': 'draw',
        'MAJOR_TYPE_ARCHIVE': 'video',
        'MAJOR_TYPE_ARTICLE': 'article',
        'MAJOR_TYPE_LIVE_RCMD': 'live',
        'MAJOR_TYPE_COMMON': 'common'
      }
      return map[major.type] || 'text'
    }
    if (type === 'DYNAMIC_TYPE_FORWARD') return 'forward'
    if (type === 'DYNAMIC_TYPE_AV') return 'video'
    if (type === 'DYNAMIC_TYPE_DRAW') return 'draw'
    if (type === 'DYNAMIC_TYPE_WORD') return 'text'
    return 'text'
  },

  extractImages(major) {
    if (!major || !major.draw || !major.draw.items) return []
    return major.draw.items.map(item => ({
      src: this.processImageUrl(item.src),
      width: item.width || 0,
      height: item.height || 0
    }))
  },

  processImageUrl(url) {
    if (!url) return ''
    url = url.replace('http://', 'https://')
    if (url.includes('hdslb.com') && !url.includes('@')) {
      return url + '@320w_200h.jpg'
    }
    return url
  },

  getImageGridType(count) {
    if (count === 0) return 'none'
    if (count === 1) return 'single'
    if (count === 2) return 'double'
    if (count === 3) return 'triple'
    return 'grid'
  },

  extractVideo(major) {
    if (!major || major.type !== 'MAJOR_TYPE_ARCHIVE' || !major.archive) return null
    const a = major.archive
    return {
      bvid: a.bvid || '',
      aid: a.aid || 0,
      title: a.title || '',
      cover: a.cover ? a.cover.replace('http:', 'https:') : '',
      desc: a.desc || '',
      duration: a.duration_text || '',
      play: a.stat ? a.stat.play : 0,
      danmaku: a.stat ? a.stat.danmaku : 0
    }
  },

  extractForward(orig) {
    if (!orig || orig.type !== 'DYNAMIC_TYPE_FORWARD' || !orig.orig) return null
    const origDyn = orig.orig
    const modules = origDyn.modules || {}
    const author = modules.module_author || {}
    const dynamic = modules.module_dynamic || {}
    const desc = dynamic.desc || {}

    return {
      authorName: author.name || '',
      text: desc.text || '转发内容'
    }
  },

  extractLive(major) {
    if (!major || major.type !== 'MAJOR_TYPE_LIVE_RCMD' || !major.live_rcmd) return null
    try {
      const info = JSON.parse(major.live_rcmd.content)
      return {
        title: info.title || '',
        cover: info.cover ? info.cover.replace('http:', 'https:') : '',
        roomId: info.room_id || 0,
        online: info.online || 0,
        areaName: info.area_name || ''
      }
    } catch (e) {
      return null
    }
  },

  formatPubTime(ts) {
    const now = Math.floor(Date.now() / 1000)
    const diff = now - ts
    if (diff < 60) return '刚刚'
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前'
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前'
    if (diff < 2592000) return Math.floor(diff / 86400) + '天前'
    const d = new Date(ts * 1000)
    return `${d.getMonth() + 1}月${d.getDate()}日`
  },

  formatCount(count) {
    if (!count || count <= 0) return ''
    if (count >= 10000) return (count / 10000).toFixed(1) + '万'
    return String(count)
  },

  onTabChange(e) {
    const mode = e.currentTarget.dataset.mode
    this.setData({ tabMode: mode, dynamics: [], offset: '', hasMore: true, error: null })
    this.loadDynamics(true)
  },

  onVtbTap(e) {
    if (this.data.tabMode === 'single') {
      this.setData({ showVtbPicker: true })
    }
  },

  onVtbPickerClose() {
    this.setData({ showVtbPicker: false })
  },

  onVtbSelect(e) {
    const vtb = e.currentTarget.dataset.vtb
    this.setData({
      currentVtb: vtb,
      showVtbPicker: false,
      dynamics: [],
      offset: '',
      hasMore: true
    })
    this.loadDynamics(true)
  },

  onDynamicTap(e) {
    const dynamic = e.currentTarget.dataset.dynamic
    if (!dynamic) return
    if (dynamic.video && dynamic.video.bvid) {
      wx.navigateTo({ url: `../vtb-detail/vtb-detail?bvid=${dynamic.video.bvid}` })
    }
  },

  onAuthorTap(e) {
    const mid = e.currentTarget.dataset.mid
    if (mid) {
      wx.navigateTo({ url: `../vtb-detail/vtb-detail?mid=${mid}` })
    }
  },

  onImageTap(e) {
    const src = e.currentTarget.dataset.src
    const urls = e.currentTarget.dataset.urls
    if (src) {
      wx.previewImage({ current: src, urls: urls || [src] })
    }
  },

  onVideoTap(e) {
    const bvid = e.currentTarget.dataset.bvid
    if (bvid) {
      wx.navigateTo({ url: `../vtb-detail/vtb-detail?bvid=${bvid}` })
    }
  },

  onLiveTap(e) {
    const roomId = e.currentTarget.dataset.roomid
    if (roomId) {
      wx.navigateTo({
        url: `plugin-private://wx2b03c6e691cd7370/pages/live-player-plugin?room_id=${roomId}`
      })
    }
  },

  onRetry() {
    this.refresh()
  },

  goToSearch() {
    wx.navigateTo({ url: '../search/search' })
  },

  goToLive() {
    wx.switchTab({ url: '../live-monitor/live-monitor' })
  }
})
