const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const db = cloud.database()
const _ = db.command
const https = require('https')

function request(url, sessdata = '') {
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'Mozilla/5.0',
      'Referer': 'https://www.bilibili.com'
    }
    if (sessdata) headers['Cookie'] = `SESSDATA=${sessdata}`

    const req = https.request(url, { headers }, (res) => {
      let data = ''
      res.on('data', chunk => data += chunk)
      res.on('end', () => resolve(JSON.parse(data)))
    })
    req.on('error', reject)
    req.end()
  })
}

exports.main = async (event, context) => {
  const BATCH_SIZE = 30

  try {
    const vtbs = await db.collection('vtbs')
      .orderBy('lastCheckedAt', 'asc')
      .limit(BATCH_SIZE)
      .get()

    if (vtbs.data.length === 0) {
      return { success: true, message: '没有需要检查的VTB' }
    }

    let newDynamicsCount = 0

    for (const vtb of vtbs.data) {
      try {
        const result = await request(
          `https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=${vtb.biliUid}`
        )

        if (result.code === 0 && result.data && result.data.items) {
          const items = result.data.items
          const lastDynamicId = vtb.lastDynamicId

          let newItems = []
          if (lastDynamicId) {
            newItems = items.filter(item => item.id_str !== lastDynamicId)
          } else {
            newItems = items.slice(0, 3)
          }

          if (newItems.length > 0) {
            const latestId = items[0].id_str

            await db.collection('vtbs').doc(vtb._id).update({
              data: {
                lastDynamicId: latestId,
                lastCheckedAt: db.serverDate()
              }
            })

            for (const item of newItems) {
              const modules = item.modules || {}
              const dynamic = modules.module_dynamic || {}
              const desc = dynamic.desc || {}
              const major = dynamic.major || {}
              const author = modules.module_author || {}

              await db.collection('updates').add({
                data: {
                  vtbBiliUid: vtb.biliUid,
                  type: 'dynamic',
                  contentId: item.id_str,
                  title: desc.text ? desc.text.substring(0, 50) : '新动态',
                  summary: desc.text || '',
                  coverUrl: major.draw && major.draw.items ? major.draw.items[0].src : '',
                  linkUrl: `https://t.bilibili.com/${item.id_str}`,
                  createdAt: author.pub_ts ? new Date(author.pub_ts * 1000) : db.serverDate(),
                  notifiedUserIds: []
                }
              })

              newDynamicsCount++
            }

            await notifyUsers(vtb, newItems)
          } else {
            await db.collection('vtbs').doc(vtb._id).update({
              data: { lastCheckedAt: db.serverDate() }
            })
          }
        }

        await sleep(600)
      } catch (err) {
        console.error(`检查VTB ${vtb.name} 动态失败:`, err)
      }
    }

    return { success: true, data: { newDynamics: newDynamicsCount } }
  } catch (err) {
    console.error('轮询动态失败:', err)
    return { success: false, message: err.message }
  }
}

async function notifyUsers(vtb, newItems) {
  const userVtbs = await db.collection('user_vtbs').where({
    vtbBiliUid: vtb.biliUid,
    notifyDynamic: true
  }).get()

  for (const uv of userVtbs.data) {
    const user = await db.collection('users').where({ openId: uv.openId }).get()
    if (user.data.length > 0 && user.data[0].settings && user.data[0].settings.dynamicNotify) {
      const settings = user.data[0].settings
      if (!isInQuietHours(settings.quietStart, settings.quietEnd)) {
        try {
          await cloud.openapi.subscribeMessage.send({
            touser: uv.openId,
            templateId: 'template_dynamic_id',
            page: `/pages/vtb-detail/vtb-detail?mid=${vtb.biliUid}`,
            data: {
              name1: { value: vtb.name },
              thing2: { value: newItems[0].modules?.module_dynamic?.desc?.text?.substring(0, 20) || '新动态' },
              time3: { value: formatTime(new Date()) }
            }
          })
        } catch (err) {
          console.error('发送动态通知失败:', err)
        }
      }
    }
  }
}

function isInQuietHours(start, end) {
  const now = new Date()
  const h = now.getHours(), m = now.getMinutes()
  const current = h * 60 + m
  const [sh, sm] = (start || '23:00').split(':').map(Number)
  const [eh, em] = (end || '08:00').split(':').map(Number)
  const s = sh * 60 + sm
  const e = eh * 60 + em
  if (s <= e) return current >= s && current < e
  return current >= s || current < e
}

function formatTime(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}
