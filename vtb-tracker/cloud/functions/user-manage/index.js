const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const db = cloud.database()

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext()
  const { action, data } = event

  switch (action) {
    case 'get':
      return await getUser(OPENID)
    case 'updateSettings':
      return await updateSettings(OPENID, data)
    case 'getFollowList':
      return await getFollowList(OPENID)
    case 'addFollow':
      return await addFollow(OPENID, data)
    case 'removeFollow':
      return await removeFollow(OPENID, data)
    default:
      return { success: false, message: '未知操作' }
  }
}

async function getUser(openId) {
  try {
    const result = await db.collection('users').where({ openId }).get()
    if (result.data.length > 0) {
      const user = result.data[0]
      delete user.sessdata
      return { success: true, data: user }
    }
    return { success: false, message: '用户不存在' }
  } catch (err) {
    return { success: false, message: err.message }
  }
}

async function updateSettings(openId, settings) {
  try {
    await db.collection('users').where({ openId }).update({
      data: { settings: settings }
    })
    return { success: true }
  } catch (err) {
    return { success: false, message: err.message }
  }
}

async function getFollowList(openId) {
  try {
    const userVtbs = await db.collection('user_vtbs').where({ openId }).get()
    const vtbIds = userVtbs.data.map(uv => uv.vtbBiliUid)

    if (vtbIds.length === 0) {
      return { success: true, data: [] }
    }

    const vtbs = await db.collection('vtbs').where({
      biliUid: db.command.in(vtbIds)
    }).get()

    return { success: true, data: vtbs.data }
  } catch (err) {
    return { success: false, message: err.message }
  }
}

async function addFollow(openId, vtbData) {
  try {
    const existingVtb = await db.collection('vtbs').where({
      biliUid: vtbData.biliUid
    }).get()

    if (existingVtb.data.length === 0) {
      await db.collection('vtbs').add({
        data: {
          biliUid: vtbData.biliUid,
          name: vtbData.name,
          face: vtbData.face,
          roomId: vtbData.roomId || 0,
          isLive: false,
          lastDynamicId: '',
          lastVideoBvid: '',
          lastCheckedAt: db.serverDate(),
          createdAt: db.serverDate()
        }
      })
    }

    const existingUserVtb = await db.collection('user_vtbs').where({
      openId: openId,
      vtbBiliUid: vtbData.biliUid
    }).get()

    if (existingUserVtb.data.length > 0) {
      return { success: false, message: '已关注' }
    }

    await db.collection('user_vtbs').add({
      data: {
        openId: openId,
        vtbBiliUid: vtbData.biliUid,
        addedAt: db.serverDate(),
        notifyDynamic: true,
        notifyVideo: true,
        notifyLive: true
      }
    })

    return { success: true }
  } catch (err) {
    return { success: false, message: err.message }
  }
}

async function removeFollow(openId, vtbData) {
  try {
    await db.collection('user_vtbs').where({
      openId: openId,
      vtbBiliUid: vtbData.biliUid
    }).remove()

    return { success: true }
  } catch (err) {
    return { success: false, message: err.message }
  }
}
