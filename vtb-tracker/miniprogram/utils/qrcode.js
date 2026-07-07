var QRCode = (function () {
  var PAD0 = 0xEC, PAD1 = 0x11
  var _typeNumber = 4
  var _errorCorrectionLevel = 'L'
  var _modules = null
  var _moduleCount = 0
  var _dataCache = null

  var QRCode = function (typeNumber, errorCorrectionLevel) {
    _typeNumber = typeNumber
    _errorCorrectionLevel = errorCorrectionLevel
    _modules = null
    _moduleCount = 0
    _dataCache = null
  }

  QRCode.prototype.addData = function (data) {
    var newData = QR8BitByte(data)
    _dataCache = newData
    _modules = null
  }

  QRCode.prototype.make = function () {
    if (_typeNumber < 1) {
      var typeNumber = 1
      for (; typeNumber < 40; typeNumber++) {
        var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, _errorCorrectionLevel)
        var buffer = QRBitBuffer()
        var totalDataCount = 0
        for (var i = 0; i < rsBlocks.length; i++) {
          totalDataCount += rsBlocks[i].dataCount
        }
        var bytes = _dataCache.getBits()
        if (bytes.length <= totalDataCount * 8) break
      }
      _typeNumber = typeNumber
    }
    makeImpl(false, getBestMaskPattern())
  }

  QRCode.prototype.getModuleCount = function () { return _moduleCount }
  QRCode.prototype.isDark = function (row, col) {
    if (row < 0 || _moduleCount <= row || col < 0 || _moduleCount <= col) throw new Error(row + ',' + col)
    return _modules[row][col]
  }

  function getBestMaskPattern() {
    var minLostPoint = 0
    var pattern = 0
    for (var i = 0; i < 8; i++) {
      makeImpl(true, i)
      var lostPoint = QRUtil.getLostPoint({ getModuleCount: function () { return _moduleCount }, isDark: function (r, c) { return _modules[r][c] } })
      if (i == 0 || minLostPoint > lostPoint) {
        minLostPoint = lostPoint
        pattern = i
      }
    }
    return pattern
  }

  function makeImpl(test, maskPattern) {
    _moduleCount = _typeNumber * 4 + 17
    _modules = new Array(_moduleCount)
    for (var row = 0; row < _moduleCount; row++) {
      _modules[row] = new Array(_moduleCount)
      for (var col = 0; col < _moduleCount; col++) {
        _modules[row][col] = null
      }
    }
    setupPositionProbePattern(0, 0)
    setupPositionProbePattern(_moduleCount - 7, 0)
    setupPositionProbePattern(0, _moduleCount - 7)
    setupPositionAdjustPattern()
    setupTimingPattern()
    setupTypeInfo(test, maskPattern)
    if (_typeNumber >= 7) setupTypeNumber(test)
    if (_dataCache == null) {
      _dataCache = QRCode.createData(_typeNumber, _errorCorrectionLevel, _dataCache ? [_dataCache] : [])
    }
    mapData(_dataCache.getBits(), maskPattern)
  }

  function setupPositionProbePattern(row, col) {
    for (var r = -1; r <= 7; r++) {
      if (row + r <= -1 || _moduleCount <= row + r) continue
      for (var c = -1; c <= 7; c++) {
        if (col + c <= -1 || _moduleCount <= col + c) continue
        if ((0 <= r && r <= 6 && (c == 0 || c == 6)) || (0 <= c && c <= 6 && (r == 0 || r == 6)) || (2 <= r && r <= 4 && 2 <= c && c <= 4)) {
          _modules[row + r][col + c] = true
        } else {
          _modules[row + r][col + c] = false
        }
      }
    }
  }

  function setupPositionAdjustPattern() {
    var pos = QRUtil.getPatternPosition(_typeNumber)
    for (var i = 0; i < pos.length; i++) {
      for (var j = 0; j < pos.length; j++) {
        var row = pos[i], col = pos[j]
        if (_modules[row][col] != null) continue
        for (var r = -2; r <= 2; r++) {
          for (var c = -2; c <= 2; c++) {
            if (r == -2 || r == 2 || c == -2 || c == 2 || (r == 0 && c == 0)) {
              _modules[row + r][col + c] = true
            } else {
              _modules[row + r][col + c] = false
            }
          }
        }
      }
    }
  }

  function setupTimingPattern() {
    for (var r = 8; r < _moduleCount - 8; r++) {
      if (_modules[r][6] != null) continue
      _modules[r][6] = (r % 2 == 0)
    }
    for (var c = 8; c < _moduleCount - 8; c++) {
      if (_modules[6][c] != null) continue
      _modules[6][c] = (c % 2 == 0)
    }
  }

  function setupTypeNumber(test) {
    var bits = QRUtil.getBCHTypeNumber(_typeNumber)
    for (var i = 0; i < 18; i++) {
      var mod = (!test && ((bits >> i) & 1) == 1)
      _modules[Math.floor(i / 3)][i % 3 + _moduleCount - 8 - 3] = mod
    }
    for (var i = 0; i < 18; i++) {
      var mod = (!test && ((bits >> i) & 1) == 1)
      _modules[i % 3 + _moduleCount - 8 - 3][Math.floor(i / 3)] = mod
    }
  }

  function setupTypeInfo(test, maskPattern) {
    var data = (_errorCorrectionLevel << 3) | maskPattern
    var bits = QRUtil.getBCHTypeInfo(data)
    for (var i = 0; i < 15; i++) {
      var mod = (!test && ((bits >> i) & 1) == 1)
      if (i < 6) { _modules[i][8] = mod }
      else if (i < 8) { _modules[i + 1][8] = mod }
      else { _modules[_moduleCount - 15 + i][8] = mod }
    }
    for (var i = 0; i < 15; i++) {
      var mod = (!test && ((bits >> i) & 1) == 1)
      if (i < 8) { _modules[8][_moduleCount - i - 1] = mod }
      else if (i < 9) { _modules[8][15 - i - 1 + 1] = mod }
      else { _modules[8][15 - i - 1] = mod }
    }
    _modules[_moduleCount - 8][8] = (!test)
  }

  function mapData(data, maskPattern) {
    var inc = -1
    var row = _moduleCount - 1
    var bitIndex = 7
    var byteIndex = 0
    for (var col = _moduleCount - 1; col > 0; col -= 2) {
      if (col == 6) col--
      while (true) {
        for (var c = 0; c < 2; c++) {
          if (_modules[row][col - c] == null) {
            var dark = false
            if (byteIndex < data.length) { dark = (((data[byteIndex] >>> bitIndex) & 1) == 1) }
            var mask = QRUtil.getMask(maskPattern, row, col - c)
            if (mask) { dark = !dark }
            _modules[row][col - c] = dark
            bitIndex--
            if (bitIndex == -1) { byteIndex++; bitIndex = 7 }
          }
        }
        row += inc
        if (row < 0 || _moduleCount <= row) { row -= inc; inc = -inc; break }
      }
    }
  }

  QRCode.createData = function (typeNumber, errorCorrectionLevel, dataArray) {
    var rsBlocks = QRRSBlock.getRSBlocks(typeNumber, errorCorrectionLevel)
    var buffer = QRBitBuffer()
    for (var i = 0; i < dataArray.length; i++) {
      var data = dataArray[i]
      buffer.put(data.getMode(), 4)
      buffer.put(data.getLength(), QRUtil.getLengthInBits(data.getMode(), typeNumber))
      data.write(buffer)
    }
    var totalDataCount = 0
    for (var i = 0; i < rsBlocks.length; i++) { totalDataCount += rsBlocks[i].dataCount }
    if (buffer.getLengthInBits() > totalDataCount * 8) {
      throw new Error('code length overflow. (' + buffer.getLengthInBits() + '>' + totalDataCount * 8 + ')')
    }
    if (buffer.getLengthInBits() + 4 <= totalDataCount * 8) { buffer.put(0, 4) }
    while (buffer.getLengthInBits() % 8 != 0) { buffer.putBit(false) }
    while (true) {
      if (buffer.getLengthInBits() >= totalDataCount * 8) break
      buffer.put(PAD0, 8)
      if (buffer.getLengthInBits() >= totalDataCount * 8) break
      buffer.put(PAD1, 8)
    }
    return QRCode.createBytes(buffer, rsBlocks)
  }

  QRCode.createBytes = function (buffer, rsBlocks) {
    var offset = 0
    var maxDcCount = 0
    var maxEcCount = 0
    var dcdata = new Array(rsBlocks.length)
    var ecdata = new Array(rsBlocks.length)
    for (var r = 0; r < rsBlocks.length; r++) {
      var dcCount = rsBlocks[r].dataCount
      var ecCount = rsBlocks[r].totalCount - dcCount
      maxDcCount = Math.max(maxDcCount, dcCount)
      maxEcCount = Math.max(maxEcCount, ecCount)
      dcdata[r] = new Array(dcCount)
      for (var i = 0; i < dcdata[r].length; i++) { dcdata[r][i] = 0xff & buffer.getBuffer()[i + offset] }
      offset += dcCount
      var rsPoly = QRUtil.getErrorCorrectPolynomial(ecCount)
      var rawPoly = QRPolynomial(dcdata[r], rsPoly.getLength() - 1)
      var modPoly = rawPoly.mod(rsPoly)
      ecdata[r] = new Array(rsPoly.getLength() - 1)
      for (var i = 0; i < ecdata[r].length; i++) {
        var modIndex = i + modPoly.getLength() - ecdata[r].length
        ecdata[r][i] = (modIndex >= 0) ? modPoly.getAt(modIndex) : 0
      }
    }
    var totalCodeCount = 0
    for (var i = 0; i < rsBlocks.length; i++) { totalCodeCount += rsBlocks[i].totalCount }
    var data = new Array(totalCodeCount)
    var index = 0
    for (var i = 0; i < maxDcCount; i++) {
      for (var r = 0; r < rsBlocks.length; r++) {
        if (i < dcdata[r].length) { data[index] = dcdata[r][i]; index++ }
      }
    }
    for (var i = 0; i < maxEcCount; i++) {
      for (var r = 0; r < rsBlocks.length; r++) {
        if (i < ecdata[r].length) { data[index] = ecdata[r][i]; index++ }
      }
    }
    return data
  }

  var QRMode = { MODE_8BIT_BYTE: 1 << 2 }
  function QR8BitByte(data) {
    var _mode = QRMode.MODE_8BIT_BYTE
    var _bytes = toUTF8Array(data)
    return {
      getMode: function () { return _mode },
      getLength: function () { return _bytes.length },
      write: function (buffer) { for (var i = 0; i < _bytes.length; i++) { buffer.put(_bytes[i], 8) } },
      getBits: function () { return _bytes }
    }
  }

  function toUTF8Array(str) {
    var utf8 = []
    for (var i = 0; i < str.length; i++) {
      var charcode = str.charCodeAt(i)
      if (charcode < 0x80) utf8.push(charcode)
      else if (charcode < 0x800) { utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f)) }
      else if (charcode < 0xd800 || charcode >= 0xe000) {
        utf8.push(0xe0 | (charcode >> 12), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f))
      } else {
        i++
        charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff))
        utf8.push(0xf0 | (charcode >> 18), 0x80 | ((charcode >> 12) & 0x3f), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f))
      }
    }
    return utf8
  }

  var QRUtil = {
    PATTERN_POSITION_TABLE: [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90], [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118], [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170]],
    G15: (1 << 10) | (1 << 8) | (1 << 5) | (1 << 4) | (1 << 2) | (1 << 1) | (1 << 0),
    G18: (1 << 12) | (1 << 11) | (1 << 10) | (1 << 9) | (1 << 8) | (1 << 5) | (1 << 2) | (1 << 0),
    G15_MASK: (1 << 14) | (1 << 12) | (1 << 10) | (1 << 4) | (1 << 1),
    getBCHTypeInfo: function (data) { var d = data << 10; while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15) >= 0) { d ^= (QRUtil.G15 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G15))) } return ((data << 10) | d) ^ QRUtil.G15_MASK },
    getBCHTypeNumber: function (data) { var d = data << 12; while (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18) >= 0) { d ^= (QRUtil.G18 << (QRUtil.getBCHDigit(d) - QRUtil.getBCHDigit(QRUtil.G18))) } return (data << 12) | d },
    getBCHDigit: function (data) { var digit = 0; while (data != 0) { digit++; data >>>= 1 } return digit },
    getPatternPosition: function (typeNumber) { return QRUtil.PATTERN_POSITION_TABLE[typeNumber - 1] },
    getMask: function (maskPattern, i, j) {
      switch (maskPattern) {
        case 0: return (i + j) % 2 == 0
        case 1: return i % 2 == 0
        case 2: return j % 3 == 0
        case 3: return (i + j) % 3 == 0
        case 4: return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 == 0
        case 5: return (i * j) % 2 + (i * j) % 3 == 0
        case 6: return ((i * j) % 2 + (i * j) % 3) % 2 == 0
        case 7: return ((i * j) % 3 + (i + j) % 2) % 2 == 0
        default: throw new Error('bad maskPattern:' + maskPattern)
      }
    },
    getErrorCorrectPolynomial: function (errorCorrectLength) {
      var a = QRPolynomial([1], 0)
      for (var i = 0; i < errorCorrectLength; i++) { a = a.multiply(QRPolynomial([1, QRMath.gexp(i)], 0)) }
      return a
    },
    getLengthInBits: function (mode, type) {
      if (1 <= type && type < 10) return 8
      else if (type < 27) return 16
      else if (type < 41) return 16
      else throw new Error('type:' + type)
    },
    getLostPoint: function (qrcode) {
      var moduleCount = qrcode.getModuleCount()
      var lostPoint = 0
      for (var row = 0; row < moduleCount; row++) {
        for (var col = 0; col < moduleCount; col++) {
          var sameCount = 0
          var dark = qrcode.isDark(row, col)
          for (var r = -1; r <= 1; r++) {
            if (row + r < 0 || moduleCount <= row + r) continue
            for (var c = -1; c <= 1; c++) {
              if (col + c < 0 || moduleCount <= col + c) continue
              if (r == 0 && c == 0) continue
              if (dark == qrcode.isDark(row + r, col + c)) { sameCount++ }
            }
          }
          if (sameCount > 5) { lostPoint += (3 + sameCount - 5) }
        }
      }
      for (var row = 0; row < moduleCount - 1; row++) {
        for (var col = 0; col < moduleCount - 1; col++) {
          var count = 0
          if (qrcode.isDark(row, col)) count++
          if (qrcode.isDark(row + 1, col)) count++
          if (qrcode.isDark(row, col + 1)) count++
          if (qrcode.isDark(row + 1, col + 1)) count++
          if (count == 0 || count == 4) { lostPoint += 3 }
        }
      }
      return lostPoint
    }
  }

  var QRMath = {
    glog: function (n) { if (n < 1) throw new Error('glog(' + n + ')'); return QRMath.LOG_TABLE[n] },
    gexp: function (n) { while (n < 0) { n += 255 } while (n >= 256) { n -= 255 } return QRMath.EXP_TABLE[n] },
    EXP_TABLE: new Array(256),
    LOG_TABLE: new Array(256)
  }
  for (var i = 0; i < 8; i++) { QRMath.EXP_TABLE[i] = 1 << i }
  for (var i = 8; i < 256; i++) { QRMath.EXP_TABLE[i] = QRMath.EXP_TABLE[i - 4] ^ QRMath.EXP_TABLE[i - 5] ^ QRMath.EXP_TABLE[i - 6] ^ QRMath.EXP_TABLE[i - 8] }
  for (var i = 0; i < 255; i++) { QRMath.LOG_TABLE[QRMath.EXP_TABLE[i]] = i }

  function QRPolynomial(num, shift) {
    if (typeof num.length == 'undefined') throw new Error(num.length + '/' + shift)
    var _num = function () {
      var offset = 0
      while (offset < num.length && num[offset] == 0) { offset++ }
      var _num = new Array(num.length - offset + shift)
      for (var i = 0; i < num.length - offset; i++) { _num[i] = num[i + offset] }
      return _num
    }()
    return {
      getAt: function (index) { return _num[index] },
      getLength: function () { return _num.length },
      multiply: function (e) {
        var num = new Array(this.getLength() + e.getLength() - 1)
        for (var i = 0; i < this.getLength(); i++) {
          for (var j = 0; j < e.getLength(); j++) {
            num[i + j] ^= QRMath.gexp(QRMath.glog(this.getAt(i)) + QRMath.glog(e.getAt(j)))
          }
        }
        return QRPolynomial(num, 0)
      },
      mod: function (e) {
        if (this.getLength() - e.getLength() < 0) return this
        var ratio = QRMath.glog(this.getAt(0)) - QRMath.glog(e.getAt(0))
        var num = new Array(this.getLength())
        for (var i = 0; i < this.getLength(); i++) { num[i] = this.getAt(i) }
        for (var i = 0; i < e.getLength(); i++) { num[i] ^= QRMath.gexp(QRMath.glog(e.getAt(i)) + ratio) }
        return QRPolynomial(num, 0).mod(e)
      }
    }
  }

  function QRRSBlock(totalCount, dataCount) {
    return { totalCount: totalCount, dataCount: dataCount }
  }
  QRRSBlock.getRSBlocks = function (typeNumber, errorCorrectionLevel) {
    var rsBlock = QRRSBlock.getRsBlockTable(typeNumber, errorCorrectionLevel)
    if (typeof rsBlock == 'undefined') throw new Error('bad rs block @ typeNumber:' + typeNumber + '/errorCorrectionLevel:' + errorCorrectionLevel)
    var length = rsBlock.length / 3
    var list = []
    for (var i = 0; i < length; i++) {
      var count = rsBlock[i * 3 + 0]
      var totalCount = rsBlock[i * 3 + 1]
      var dataCount = rsBlock[i * 3 + 2]
      for (var j = 0; j < count; j++) { list.push(QRRSBlock(totalCount, dataCount)) }
    }
    return list
  }
  QRRSBlock.getRsBlockTable = function (typeNumber, errorCorrectionLevel) {
    switch (errorCorrectionLevel) {
      case 'L': return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 0]
      case 'M': return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 1]
      case 'Q': return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 2]
      case 'H': return QRRSBlock.RS_BLOCK_TABLE[(typeNumber - 1) * 4 + 3]
      default: return undefined
    }
  }
  QRRSBlock.RS_BLOCK_TABLE = [
    1, 26, 19, 1, 26, 16, 1, 26, 13, 1, 26, 9,
    1, 44, 34, 1, 44, 28, 1, 44, 22, 1, 44, 16,
    1, 70, 55, 1, 70, 44, 2, 35, 17, 2, 35, 13,
    1, 100, 80, 2, 50, 32, 2, 50, 24, 4, 25, 9,
    1, 134, 108, 2, 67, 43, 2, 33, 15, 2, 33, 11,
    2, 86, 68, 4, 43, 27, 4, 43, 19, 4, 43, 15,
    2, 98, 78, 4, 49, 31, 2, 32, 14, 4, 39, 13,
    2, 121, 97, 2, 60, 38, 4, 40, 18, 4, 40, 14,
    2, 146, 116, 3, 58, 36, 4, 36, 16, 4, 36, 12,
    2, 86, 68, 4, 69, 43, 6, 43, 19, 6, 43, 15,
    4, 101, 81, 1, 80, 50, 4, 50, 22, 3, 36, 12,
    2, 116, 92, 6, 58, 36, 4, 46, 20, 7, 42, 14,
    4, 133, 107, 8, 59, 37, 8, 44, 20, 12, 33, 11,
    3, 145, 115, 4, 64, 40, 11, 36, 16, 11, 36, 12,
    5, 109, 87, 5, 65, 41, 5, 54, 24, 11, 36, 12,
    5, 122, 98, 7, 73, 45, 15, 43, 19, 3, 45, 15,
    1, 135, 107, 5, 86, 54, 1, 50, 22, 2, 42, 14,
    5, 150, 120, 1, 90, 60, 15, 64, 28, 2, 42, 14
  ]

  function QRBitBuffer() {
    var _buffer = []
    var _length = 0
    return {
      getBuffer: function () { return _buffer },
      getLengthInBits: function () { return _length },
      put: function (num, length) { for (var i = 0; i < length; i++) { this.putBit(((num >>> (length - i - 1)) & 1) == 1) } },
      putBit: function (bit) {
        var bufIndex = Math.floor(_length / 8)
        if (_buffer.length <= bufIndex) { _buffer.push(0) }
        if (bit) { _buffer[bufIndex] |= (0x80 >>> (_length % 8)) }
        _length++
      }
    }
  }

  return QRCode
})()

module.exports = QRCode
