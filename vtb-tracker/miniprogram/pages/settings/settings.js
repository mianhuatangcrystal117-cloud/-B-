const storage = require('../../utils/storage')

Page({
  data: {
    settings: {
      dynamicNotify: true,
      videoNotify: true,
      liveNotify: true,
      quietStart: '23:00',
      quietEnd: '08:00'
    },
    isLoggedIn: false,
    userInfo: null
  },

  onShow() {
    const settings = storage.getSettings()
    const userInfo = storage.getUserInfo()
    this.setData({
      settings: settings,
      isLoggedIn: !!userInfo,
      userInfo: userInfo
    })
  },

  onPullDownRefresh() {
    this.onShow()
    wx.stopPullDownRefresh()
  },

  onDynamicNotifyChange(e) {
    this.updateSetting('dynamicNotify', e.detail.value)
  },

  onVideoNotifyChange(e) {
    this.updateSetting('videoNotify', e.detail.value)
  },

  onLiveNotifyChange(e) {
    this.updateSetting('liveNotify', e.detail.value)
  },

  onQuietStartChange(e) {
    this.updateSetting('quietStart', e.detail.value)
  },

  onQuietEndChange(e) {
    this.updateSetting('quietEnd', e.detail.value)
  },

  updateSetting(key, value) {
    const settings = this.data.settings
    settings[key] = value
    storage.setSettings(settings)
    getApp().globalData.notificationSettings = settings
    this.setData({ settings })
  },

  onSubscribeMessage() {
    wx.requestSubscribeMessage({
      tmplIds: [
        'template_dynamic_id',
        'template_video_id',
        'template_live_id'
      ],
      success(res) {
        wx.showToast({ title: '授权成功', icon: 'success' })
      },
      fail(err) {
        console.error('授权失败:', err)
        wx.showToast({ title: '授权失败', icon: 'none' })
      }
    })
  },

  goToAuth() {
    wx.navigateTo({ url: '../auth/auth' })
  },

  onClearCache() {
    wx.showModal({
      title: '清除缓存',
      content: '确定要清除所有本地缓存吗？',
      success(res) {
        if (res.confirm) {
          wx.clearStorageSync()
          wx.showToast({ title: '已清除', icon: 'success' })
        }
      }
    })
  },

  onAbout() {
    wx.showModal({
      title: '关于',
      content: 'VTB动态追踪 v1.0\n实时追踪虚拟主播动态、视频、直播',
      showCancel: false
    })
  }
})
