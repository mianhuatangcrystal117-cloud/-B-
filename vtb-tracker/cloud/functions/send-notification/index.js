const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })

exports.main = async (event, context) => {
  const { openId, templateId, page, data } = event

  try {
    const result = await cloud.openapi.subscribeMessage.send({
      touser: openId,
      templateId: templateId,
      page: page || '/pages/index/index',
      data: data,
      miniprogramState: 'formal'
    })

    return { success: true, data: result }
  } catch (err) {
    console.error('发送订阅消息失败:', err)

    if (err.errCode === 43101) {
      return { success: false, message: '用户拒绝接收消息', errCode: err.errCode }
    }
    if (err.errCode === 43201) {
      return { success: false, message: '用户已拒绝该模板消息', errCode: err.errCode }
    }

    return { success: false, message: err.message, errCode: err.errCode }
  }
}
