const mixinKeyEncTab = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61,
  26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36,
  20, 34, 44, 52
]

function getMixinKey(orig) {
  return mixinKeyEncTab.map(n => orig[n]).join('').slice(0, 32)
}

function encWbi(params, img_key, sub_key) {
  const mixin_key = getMixinKey(img_key + sub_key)
  const curr_time = Math.round(Date.now() / 1000)

  params.wts = curr_time

  const paramsArr = Object.keys(params).sort()
  const query = paramsArr
    .map(key => {
      const val = params[key]
      return `${encodeURIComponent(key)}=${encodeURIComponent(val)}`
    })
    .join('&')

  const md5 = require('./md5')
  const wbi_sign = md5(query + mixin_key)
  params.w_rid = wbi_sign

  return params
}

function sign(params, img_key, sub_key) {
  return encWbi(params, img_key, sub_key)
}

module.exports = {
  sign,
  getMixinKey,
  encWbi
}
