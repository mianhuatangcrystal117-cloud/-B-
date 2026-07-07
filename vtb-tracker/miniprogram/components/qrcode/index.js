Component({
  properties: {
    text: { type: String, value: '' }
  },

  data: {
    qrImageUrl: ''
  },

  observers: {
    'text': function (text) {
      if (text) {
        this.setData({
          qrImageUrl: 'https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=' + encodeURIComponent(text)
        })
      } else {
        this.setData({ qrImageUrl: '' })
      }
    }
  }
})
