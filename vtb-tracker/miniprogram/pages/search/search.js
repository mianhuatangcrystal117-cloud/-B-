const biliAPI = require('../../utils/bilibili-api')
const storage = require('../../utils/storage')

Page({
  data: {
    keyword: '',
    searchResults: [],
    loading: false,
    searched: false
  },

  onPullDownRefresh() {
    if (this.data.keyword) {
      this.onSearch()
    }
    wx.stopPullDownRefresh()
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value })
  },

  async onSearch() {
    const keyword = this.data.keyword.trim()
    if (!keyword) return

    this.setData({ loading: true, searched: true })

    try {
      const result = await biliAPI.searchUser(keyword)
      if (result && result.result) {
        const users = result.result.map(user => ({
          mid: user.mid,
          uname: user.uname,
          face: user.upic,
          sign: user.usign,
          fans: user.fans,
          videos: user.videos,
          isFollow: this.isAlreadyFollowed(user.mid)
        }))
        this.setData({ searchResults: users })
      } else {
        this.setData({ searchResults: [] })
      }
    } catch (err) {
      console.error('搜索失败:', err)
      wx.showToast({ title: '搜索失败', icon: 'none' })
    } finally {
      this.setData({ loading: false })
    }
  },

  isAlreadyFollowed(mid) {
    const followList = storage.getFollowList()
    return followList.some(v => v.biliUid === mid)
  },

  async onAddVtb(e) {
    const user = e.currentTarget.dataset.user
    if (user.isFollow) {
      wx.showToast({ title: '已关注', icon: 'none' })
      return
    }

    wx.showLoading({ title: '添加中...' })
    const vtb = {
      biliUid: user.mid,
      name: user.uname,
      face: user.face,
      roomId: 0,
      isLive: false
    }

    await storage.addFollowWithInfo(vtb)
    wx.hideLoading()

    const results = this.data.searchResults.map(item => {
      if (item.mid === user.mid) {
        item.isFollow = true
      }
      return item
    })
    this.setData({ searchResults: results })

    wx.showToast({ title: '添加成功', icon: 'success' })
  },

  onClear() {
    this.setData({ keyword: '', searchResults: [], searched: false })
  }
})
