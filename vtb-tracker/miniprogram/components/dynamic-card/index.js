Component({
  properties: {
    dynamic: {
      type: Object,
      value: {}
    }
  },

  data: {},

  methods: {
    onTap() {
      this.triggerEvent('tap', { dynamic: this.data.dynamic })
    },

    onAuthorTap() {
      const mid = this.data.dynamic.authorMid
      if (mid) {
        this.triggerEvent('authortap', { mid })
      }
    },

    previewImage(e) {
      const src = e.currentTarget.dataset.src
      const urls = this.data.dynamic.images || [src]
      wx.previewImage({ current: src, urls })
    }
  }
})
