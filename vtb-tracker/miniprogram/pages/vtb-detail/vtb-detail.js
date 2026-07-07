const biliAPI = require('../../utils/bilibili-api')
const storage = require('../../utils/storage')

Page({
  data: {
    mid: 0,
    vtbInfo: null,
    dynamics: [],
    videos: [],
    liveInfo: null,
    activeTab: 'dynamic',
    loading: false,
    loadingMore: false,
    hasMore: true,
    offset: '',
    isFollowed: false,
    showLinkModal: false,
    currentJumpUrl: ''
  },

  onLoad(options) {
    if (options.mid) {
      var mid = parseInt(options.mid)
      var app = getApp()
      var list = app.getList()
      var cached = null
      for (var i = 0; i < list.length; i++) {
        if (list[i].biliUid === mid) { cached = list[i]; break }
      }

      var initData = { mid: mid }
      if (cached) {
        initData.vtbInfo = {
          mid: cached.biliUid,
          name: cached.name,
          face: cached.face,
          sign: cached.sign || '',
          roomId: cached.roomId || 0
        }
        if (cached.isLive) {
          initData.liveInfo = {
            roomid: cached.roomId,
            title: cached.title || '',
            liveStatus: 1,
            cover: cached.cover || '',
            online: cached.online || 0
          }
        }
      }
      initData.isFollowed = this.checkIsFollowed(mid)
      this.setData(initData)
    }
  },

  onShow() {
    if (this.data.mid) {
      this.setData({ isFollowed: this.checkIsFollowed(this.data.mid) })
      if (this.data.activeTab === 'dynamic' && this.data.dynamics.length === 0) {
        this.loadDynamics(true)
      } else if (this.data.activeTab === 'video' && this.data.videos.length === 0) {
        this.loadVideos()
      }
    }
  },

  async onPullDownRefresh() {
    try {
      await this.loadVtbInfo()
      if (this.data.activeTab === 'dynamic') {
        await this.loadDynamics(true)
      } else {
        this.setData({ videos: [] })
        await this.loadVideos()
      }
    } catch (e) {}
    wx.stopPullDownRefresh()
  },

  checkIsFollowed(mid) {
    var followList = storage.getFollowList()
    for (var i = 0; i < followList.length; i++) {
      if (followList[i].biliUid === mid) return true
    }
    return false
  },

  loadCachedInfo() {
    var app = getApp()
    var list = app.getList()
    var cached = null
    for (var i = 0; i < list.length; i++) {
      if (list[i].biliUid === this.data.mid) { cached = list[i]; break }
    }
    if (cached) {
      var vtbInfo = {
        mid: cached.biliUid,
        name: cached.name,
        face: cached.face,
        sign: cached.sign || '',
        roomId: cached.roomId || 0
      }
      var liveInfo = cached.isLive ? {
        roomid: cached.roomId,
        title: cached.title || '',
        liveStatus: 1,
        cover: cached.cover || '',
        online: cached.online || 0
      } : null
      this.setData({ vtbInfo, liveInfo })
      return true
    }
    return false
  },

  async loadVtbInfo() {
    try {
      const info = await biliAPI.getUserInfo(this.data.mid)
      const liveRoom = info.live_room || null
      const isLive = liveRoom && liveRoom.liveStatus === 1
      this.setData({
        vtbInfo: {
          mid: info.mid,
          name: info.name,
          face: info.face,
          sign: info.sign || '',
          roomId: liveRoom ? liveRoom.roomid : 0
        },
        liveInfo: isLive ? liveRoom : null
      })

      var app = getApp()
      var list = app.getList()
      var changed = false
      for (var i = 0; i < list.length; i++) {
        if (list[i].biliUid === this.data.mid) {
          if (list[i].isLive !== isLive) {
            list[i].isLive = isLive
            if (isLive) {
              list[i].title = liveRoom.title || ''
              list[i].cover = liveRoom.cover || ''
              list[i].online = liveRoom.online || 0
              if (liveRoom.roomid) list[i].roomId = liveRoom.roomid
            }
            changed = true
          }
          break
        }
      }
      if (changed) {
        app.globalData.liveVtbs = list.filter(function(v) { return v.isLive })
        app.globalData.version++
      }
    } catch (err) {
      console.error('获取用户信息失败:', err)
    }
  },

  onTabChange(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ activeTab: tab })
    if (tab === 'dynamic' && this.data.dynamics.length === 0) {
      this.loadDynamics(true)
    } else if (tab === 'video' && this.data.videos.length === 0) {
      this.loadVideos()
    }
  },

  async loadDynamics(isRefresh = false) {
    if (this.data.loading || this.data.loadingMore) return

    if (isRefresh) {
      this.setData({ loading: true, dynamics: [], offset: '', hasMore: true })
    } else if (!this.data.hasMore) {
      return
    }

    this.setData({ loadingMore: !isRefresh })
    try {
      const params = { host_mid: this.data.mid }
      if (!isRefresh && this.data.offset) params.offset = this.data.offset
      const result = await biliAPI.getDynamicList(this.data.mid, isRefresh ? '' : this.data.offset)
      if (result && result.items) {
        const newDynamics = result.items
          .filter(item => {
            const basic = item.basic || {}
            const tag = (item.modules && item.modules.module_tag) ? item.modules.module_tag.text : ''
            console.log('动态:', item.id_str, 'basic:', JSON.stringify(basic), 'tag:', tag)
            if (basic.is_only_fans) {
              console.log('过滤仅粉丝可见:', item.id_str)
              return false
            }
            return true
          })
          .map(item => this.formatDynamic(item))
        const dynamics = isRefresh ? newDynamics : [...this.data.dynamics, ...newDynamics]
        this.setData({
          dynamics,
          offset: result.offset || '',
          hasMore: !!result.has_more
        })

        const opusDynamics = newDynamics.filter(d => d.type === 'DYNAMIC_TYPE_DRAW' && !d.images.length && d.id)
        const MAX_DETAIL = 5
        const DELAY = 1500
        let fetched = 0

        for (const dyn of opusDynamics) {
          if (fetched >= MAX_DETAIL) break
          try {
            await new Promise(r => setTimeout(r, DELAY))
            const detail = await biliAPI.getDynamicDetail(dyn.id)
            if (detail && detail.item) {
              const modules = detail.item.modules || {}
              const major = modules.module_dynamic ? modules.module_dynamic.major || {} : {}
              if (major.opus && major.opus.pics) {
                const images = major.opus.pics.map(p => (p.url || '').replace('http://', 'https://')).filter(Boolean)
                if (images.length > 0) {
                  const idx = this.data.dynamics.findIndex(d => d.id === dyn.id)
                  if (idx >= 0) {
                    this.setData({ [`dynamics[${idx}].images`]: images })
                  }
                }
              }
            }
            fetched++
          } catch (e) {
            break
          }
        }
      }
    } catch (err) {
      console.error('加载动态失败:', err)
      wx.showToast({ title: '加载动态失败', icon: 'none' })
    } finally {
      this.setData({ loading: false, loadingMore: false })
    }
  },

  onReachBottom() {
    if (this.data.activeTab === 'dynamic' && this.data.hasMore) {
      this.loadDynamics(false)
    }
  },

  formatDynamic(item) {
    try {
      const modules = item.modules || {}
      const author = modules.module_author || {}
      const dynamic = modules.module_dynamic || {}
      const desc = dynamic.desc || {}
      const major = dynamic.major || {}
      const tag = modules.module_tag || {}
      const isPinned = tag.text === '置顶'

      let text = ''
      if (desc.rich_text_nodes && desc.rich_text_nodes.length > 0) {
        text = desc.rich_text_nodes.map(n => n.text || '').join('')
      } else if (desc.text) {
        text = desc.text
      }

      let jumpUrl = ''
      if (major.opus) {
        if (major.opus.summary && major.opus.summary.text) {
          text = major.opus.summary.text
        } else if (major.opus.summary && major.opus.summary.rich_text_nodes) {
          text = major.opus.summary.rich_text_nodes.map(n => n.text || '').join('')
        }
        if (major.opus.title && !text) {
          text = major.opus.title
        }
        if (major.opus.jump_url) {
          jumpUrl = major.opus.jump_url
          if (jumpUrl.startsWith('//')) jumpUrl = 'https:' + jumpUrl
        }
      }

      if (!text && major.archive && major.archive.desc) {
        text = major.archive.desc
      }

      let images = []
      if (major.draw && major.draw.items) {
        images = major.draw.items.map(i => (i.src || '').replace('http://', 'https://')).filter(Boolean)
      }
      if (images.length === 0 && major.opus && major.opus.pics) {
        images = major.opus.pics.map(p => (p.url || '').replace('http://', 'https://')).filter(Boolean)
      }

      let coverUrl = ''
      if (images.length > 0) {
        coverUrl = images[0]
      } else if (major.archive && major.archive.cover) {
        coverUrl = this.processCoverUrl(major.archive.cover)
      }

      let videoTitle = ''
      if (major.archive && major.archive.title) {
        videoTitle = major.archive.title
      }

      let isForward = false
      let origText = ''
      let origAuthor = ''
      let origImages = []

      if (item.type === 'DYNAMIC_TYPE_FORWARD' && item.orig) {
        isForward = true
        const origModules = item.orig.modules || {}
        const origAuthorInfo = origModules.module_author || {}
        const origDynamic = origModules.module_dynamic || {}
        const origDesc = origDynamic.desc || {}
        const origMajor = origDynamic.major || {}

        origAuthor = origAuthorInfo.name || ''

        if (origDesc.rich_text_nodes && origDesc.rich_text_nodes.length > 0) {
          origText = origDesc.rich_text_nodes.map(n => n.text || '').join('')
        } else if (origDesc.text) {
          origText = origDesc.text
        }

        if (origMajor.opus && origMajor.opus.summary) {
          origText = origMajor.opus.summary.text || origText
        }

        if (origMajor.draw && origMajor.draw.items) {
          origImages = origMajor.draw.items.map(i => (i.src || '').replace('http://', 'https://')).filter(Boolean)
        }
        if (origImages.length === 0 && origMajor.opus && origMajor.opus.pics) {
          origImages = origMajor.opus.pics.map(p => (p.url || '').replace('http://', 'https://')).filter(Boolean)
        }
      }

      return {
        id: item.id_str,
        type: item.type,
        text: text,
        pubTime: author.pub_time || '',
        coverUrl: coverUrl,
        images: images,
        videoTitle: videoTitle,
        jumpUrl: jumpUrl,
        isPinned,
        isForward,
        origText,
        origAuthor,
        origImages
      }
    } catch (e) {
      console.warn('解析动态失败:', e)
      return { id: item.id_str, type: item.type, text: '动态加载失败', pubTime: '' }
    }
  },

  async loadVideos() {
    this.setData({ loading: true })
    try {
      const result = await biliAPI.getVideoList(this.data.mid)
      if (result && result.list && result.list.vlist) {
        const videos = result.list.vlist.map(v => ({
          bvid: v.bvid,
          title: v.title,
          cover: this.processCoverUrl(v.pic),
          play: v.play,
          duration: v.length,
          created: v.created
        }))
        this.setData({ videos })
      }
    } catch (err) {
      console.error('加载视频失败:', err)
      wx.showToast({ title: '加载视频失败', icon: 'none' })
    } finally {
      this.setData({ loading: false })
    }
  },

  processCoverUrl(url) {
    if (!url) return ''
    url = url.replace('http://', 'https://')
    if (url.includes('hdslb.com') && !url.includes('@')) {
      return url + '@320w_200h.jpg'
    }
    return url
  },

  onImageError(e) {
    console.warn('图片加载失败:', e.currentTarget.dataset.src)
  },

  onFollow() {
    if (this.data.isFollowed) {
      storage.removeFollow(this.data.mid)
      this.setData({ isFollowed: false })
      wx.showToast({ title: '已取消关注', icon: 'success' })
    } else {
      const vtb = {
        biliUid: this.data.mid,
        name: this.data.vtbInfo.name,
        face: this.data.vtbInfo.face,
        roomId: this.data.vtbInfo.roomId,
        isLive: false
      }
      storage.addFollow(vtb)
      this.setData({ isFollowed: true })
      wx.showToast({ title: '已关注', icon: 'success' })
    }
  },

  onGoToLive() {
    if (this.data.liveInfo && this.data.liveInfo.roomid) {
      wx.navigateTo({
        url: `../live-monitor/live-monitor?roomId=${this.data.liveInfo.roomid}`
      })
    }
  },

  onOpenDynamic(e) {
    const url = e.currentTarget.dataset.url
    if (url) {
      this.setData({ showLinkModal: true, currentJumpUrl: url })
    }
  },

  onCloseLinkModal() {
    this.setData({ showLinkModal: false, currentJumpUrl: '' })
  },

  onOpenInBilibili() {
    const url = this.data.currentJumpUrl
    this.setData({ showLinkModal: false, currentJumpUrl: '' })
    if (url) {
      const opusId = url.match(/opus\/(\d+)/)
      const dynamicId = url.match(/dynamic\/(\d+)/)
      let bilibiliUrl = ''
      if (opusId) {
        bilibiliUrl = `bilibili://opus/${opusId[1]}`
      } else if (dynamicId) {
        bilibiliUrl = `bilibili://detail/${dynamicId[1]}`
      }
      if (bilibiliUrl) {
        wx.navigateToMiniProgram({
          appId: 'wx7564fd5313d24844',
          path: `pages/opus/opus?id=${opusId ? opusId[1] : dynamicId[1]}`,
          fail() {
            wx.setClipboardData({
              data: url,
              success() {
                wx.showToast({ title: '链接已复制，请在浏览器中打开', icon: 'none', duration: 3000 })
              }
            })
          }
        })
      } else {
        wx.setClipboardData({
          data: url,
          success() {
            wx.showToast({ title: '链接已复制，请在浏览器中打开', icon: 'none', duration: 3000 })
          }
        })
      }
    }
  },

  onCopyLink() {
    const url = this.data.currentJumpUrl
    this.setData({ showLinkModal: false, currentJumpUrl: '' })
    if (url) {
      wx.setClipboardData({
        data: url,
        success() {
          wx.showToast({ title: '链接已复制', icon: 'success' })
        }
      })
    }
  }
})
