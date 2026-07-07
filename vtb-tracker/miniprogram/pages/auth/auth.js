const storage = require('../../utils/storage')
const biliAPI = require('../../utils/bilibili-api')

Page({
  data: {
    isLoggedIn: false,
    userInfo: null,
    loading: false,
    loginMode: 'qr',
    qrUrl: '',
    qrKey: '',
    qrBuvid3: '',
    qrStatus: 'waiting',
    statusText: '请使用哔哩哔哩APP扫码登录',
    pollTimer: null,
    sessdata: '',
    isPolling: false
  },

  onLoad() {
    this.checkLogin()
  },

  onShow() {
    if (!this.data.isLoggedIn && !this.data.isPolling) {
      this.startQRLogin()
    }
  },

  onHide() {
    this.stopPoll()
  },

  onUnload() {
    this.stopPoll()
  },

  checkLogin() {
    const userInfo = storage.getUserInfo()
    if (userInfo && userInfo.sessdata) {
      this.setData({ isLoggedIn: true, userInfo })
    }
  },

  async startQRLogin() {
    this.setData({ loading: true, qrStatus: 'waiting', statusText: '正在获取二维码...' })

    try {
      const res = await wx.cloud.callFunction({
        name: 'bilibili-login',
        data: { action: 'generate' }
      })

      if (res.result && res.result.success) {
        this.setData({
          qrUrl: res.result.data.url,
          qrKey: res.result.data.qrcode_key,
          qrBuvid3: res.result.data.buvid3 || '',
          loading: false,
          statusText: '请使用哔哩哔哩APP扫码登录'
        })
        this.startPoll()
      } else {
        throw new Error(res.result ? res.result.message : '获取二维码失败')
      }
    } catch (err) {
      console.error('获取二维码失败:', err)
      this.setData({
        loading: false,
        qrStatus: 'error',
        statusText: '获取二维码失败，点击重试'
      })
    }
  },

  startPoll() {
    this.stopPoll()
    this.setData({ isPolling: true })
    const timer = setInterval(() => {
      this.pollLoginStatus()
    }, 2000)
    this.setData({ pollTimer: timer })
  },

  stopPoll() {
    if (this.data.pollTimer) {
      clearInterval(this.data.pollTimer)
      this.setData({ pollTimer: null, isPolling: false })
    }
  },

  async pollLoginStatus() {
    if (!this.data.qrKey) {
      console.warn('无qrKey，跳过轮询')
      return
    }

    console.log('轮询中...', this.data.qrKey)
    try {
      const res = await wx.cloud.callFunction({
        name: 'bilibili-login',
        data: {
          action: 'poll',
          qrcode_key: this.data.qrKey,
          buvid3: this.data.qrBuvid3
        }
      })

      console.log('轮询结果:', JSON.stringify(res.result))

      const result = res.result
      if (!result) return

      if (result.success && result.status === 'success' && result.data) {
        this.stopPoll()
        this.setData({ qrStatus: 'success', statusText: '登录成功！' })

        const userInfo = {
          mid: result.data.mid,
          uname: result.data.uname,
          face: result.data.face,
          sessdata: result.data.sessdata,
          dedeUserId: result.data.dedeUserId || '',
          biliJct: result.data.biliJct || ''
        }

        storage.setUserInfo(userInfo)
        getApp().globalData.userInfo = userInfo

        setTimeout(() => {
          this.setData({ isLoggedIn: true, userInfo })
          wx.showToast({ title: '登录成功', icon: 'success' })
        }, 500)
        return
      }

      if (result.status === 'scanned') {
        this.setData({ qrStatus: 'scanned', statusText: '已扫码，请在手机上确认登录' })
      } else if (result.status === 'expired') {
        this.stopPoll()
        this.setData({ qrStatus: 'expired', statusText: '二维码已过期，点击刷新' })
      }
    } catch (err) {
      console.warn('轮询登录状态失败:', err)
    }
  },

  onRefreshQR() {
    this.startQRLogin()
  },

  onQRTap() {
    if (this.data.qrStatus === 'expired' || this.data.qrStatus === 'error') {
      this.startQRLogin()
    }
  },

  switchToManual() {
    this.stopPoll()
    this.setData({ loginMode: 'manual' })
  },

  switchToQR() {
    this.setData({ loginMode: 'qr' })
    this.startQRLogin()
  },

  onSessdataInput(e) {
    this.setData({ sessdata: e.detail.value })
  },

  async onManualLogin() {
    const sessdata = this.data.sessdata.trim()
    if (!sessdata) {
      wx.showToast({ title: '请输入SESSDATA', icon: 'none' })
      return
    }

    this.setData({ loading: true })

    try {
      const navInfo = await biliAPI.getNavInfo(sessdata)
      const userInfo = {
        mid: navInfo.mid,
        uname: navInfo.uname,
        face: navInfo.face,
        sessdata
      }

      storage.setUserInfo(userInfo)
      getApp().globalData.userInfo = userInfo

      this.setData({ isLoggedIn: true, userInfo, loading: false })
      wx.showToast({ title: '登录成功', icon: 'success' })
    } catch (err) {
      wx.showToast({ title: 'SESSDATA无效', icon: 'none' })
      this.setData({ loading: false })
    }
  },

  onCopyGuide() {
    wx.setClipboardData({
      data: 'SESSDATA获取方法：\n1. 浏览器登录 bilibili.com\n2. 按F12打开开发者工具\n3. 在Application-Cookies中找到SESSDATA\n4. 复制其值',
      success() {
        wx.showToast({ title: '已复制', icon: 'success' })
      }
    })
  },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '确定要退出B站账号吗？关注列表将被清空。',
      success: (res) => {
        if (res.confirm) {
          storage.remove(storage.KEYS.USER_INFO)
          storage.setFollowList([])
          getApp().globalData.userInfo = null
          this.setData({ isLoggedIn: false, userInfo: null, sessdata: '' })
          this.startQRLogin()
          wx.showToast({ title: '已退出', icon: 'success' })
        }
      }
    })
  },

  goBack() {
    wx.navigateBack()
  }
})
