import {parseString} from 'xml2js'
import {request as requestHttps} from 'https'
import {request as requestHttp} from 'http'
import * as fs from 'fs'
import {URL} from 'node:url'

const
  defaultHeader = {
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'fr,fr-FR;q=0.8,en-US;q=0.5,en;q=0.3',
    'Connection': 'keep-alive',
    'language': 'fr',
    'User-Agent': 'TelmiSync/0.18.0 ( https://github.com/DantSu/Telmi-Sync )',
  },

  htmlTag = '<!DOCTYPE html>',

  // Download robustness: no answer within 30 s, or no data for 60 s while downloading, is an error (a stalled
  // connection used to hang the whole build); a connection cut during a download resumes where it stopped
  // (Range) up to MAX_RESUMES times; a redirect keeps the bytes already there.
  CONNECT_TIMEOUT = 30000,
  IDLE_TIMEOUT = 60000,
  MAX_RESUMES = 5,
  MAX_REDIRECTS = 10,
  fileSize = (filePath) => {
    try {
      return fs.statSync(filePath).size
    } catch (e) {
      return 0
    }
  },

  downloadRangeFile = (fileUrl, filePath, resolve, reject, onProgress, bytesStart, state = {resumes: 0, redirects: 0}) => {
    try {
      let settled = false, responded = false, canResume = false
      const
        isHttps = fileUrl.substring(0, 6) === 'https:',
        request = isHttps ? requestHttps : requestHttp,
        file = fs.createWriteStream(filePath, {flags: 'a'}),
        fail = (e) => {
          if (!settled) {
            settled = true
            file.close()
            reject(e)
          }
        },
        // same file, same url, from what is written on disk
        resume = (e, canResume) => {
          if (settled) {
            return
          }
          settled = true
          file.end(() => {
            if (canResume && state.resumes < MAX_RESUMES) {
              return setTimeout(
                () => downloadRangeFile(fileUrl, filePath, resolve, reject, onProgress, fileSize(filePath), {...state, resumes: state.resumes + 1}),
                2000 * (state.resumes + 1)
              )
            }
            reject(e)
          })
        },
        req = request(
          fileUrl,
          {
            method: 'GET',
            rejectUnauthorized: false,
            timeout: CONNECT_TIMEOUT,
            headers: Object.assign(
              {...defaultHeader},
              bytesStart > 0 ? {'Range': 'bytes=' + bytesStart + '-' + (bytesStart + 268435455)} : null
            )
          },
          (res) => {
            req.removeAllListeners('timeout')
            responded = true
            canResume = res.headers['accept-ranges'] === 'bytes' || res.statusCode === 206
            req.setTimeout(IDLE_TIMEOUT, () => req.destroy(Object.assign(new Error('download stalled, no data for 60 s : ' + fileUrl), {code: 'ETIMEDOUT'})))
            res.on('error', (e) => resume(e, canResume))
            res.on('aborted', () => resume(new Error('Connection reset : ' + fileUrl), canResume))

            // asked for the rest of a file that was in fact complete
            if (res.statusCode === 416 && bytesStart > 0) {
              res.resume()
              settled = true
              file.close()
              return resolve(filePath)
            }

            if (res.statusCode < 200 || res.statusCode >= 400) {
              res.resume()
              return fail(new Error('statusCode=' + res.statusCode + ' : ' + fileUrl))
            }

            if (res.statusCode >= 300 && res.statusCode < 400) {
              res.resume()
              if (typeof res.headers['location'] === 'string' && res.headers['location'] !== fileUrl && state.redirects < MAX_REDIRECTS) {
                settled = true
                const next = res.headers['location'].startsWith('/') ? new URL(fileUrl).origin + res.headers['location'] : res.headers['location']
                return file.end(() => downloadRangeFile(next, filePath, resolve, reject, onProgress, bytesStart, {...state, redirects: state.redirects + 1}))
              }
              return fail(new Error('statusCode=' + res.statusCode + ' : ' + fileUrl))
            }

            // the server ignored the Range header and sends the whole file again: start the file over
            if (bytesStart > 0 && res.statusCode === 200) {
              fs.truncateSync(filePath, 0)
              bytesStart = 0
            }

            const bytesLength = res.headers['content-length'] !== undefined ? bytesStart + parseInt(res.headers['content-length'], 10) : undefined
            let bytesLengthDownloaded = bytesStart
            res.on('data', (d) => {
              bytesLengthDownloaded += d.length
              onProgress(Math.round(bytesLengthDownloaded / (bytesLength || bytesLengthDownloaded) * 100), 100)
            })

            res.pipe(file)
            file.on('finish', () => {
              if (settled) {
                return
              }
              settled = true
              file.close()

              const downloadNextRange = () => {
                // a 206 answer only covers a part: the rest is asked for (files over 256 MB)
                const total = res.statusCode === 206 && typeof res.headers['content-range'] === 'string'
                  ? parseInt(res.headers['content-range'].split('/')[1], 10) : NaN
                if (res.statusCode !== 206 || !(total > 0) || fileSize(filePath) >= total) {
                  return resolve(filePath)
                }
                downloadRangeFile(fileUrl, filePath, resolve, reject, onProgress, fileSize(filePath), state)
              }

              if (bytesLengthDownloaded > 64000) {
                return downloadNextRange()
              }
              const content = fs.readFileSync(filePath).toString('utf8')
              if (content.substring(0, htmlTag.length) !== htmlTag) {
                return downloadNextRange()
              }
              const startPos = content.toLowerCase().indexOf(' url=') + 5
              if (startPos === 4) {
                return downloadNextRange()
              }
              const endPos = content.indexOf('"', startPos)
              if (endPos === -1) {
                return downloadNextRange()
              }
              return downloadFile(content.substring(startPos, endPos), filePath, onProgress)
                .then((filePath) => resolve(filePath))
                .catch((e) => reject(e))
            })
          }
        )
      // before the answer: an error; while downloading: the download resumes
      req.on('error', (e) => responded ? resume(e, canResume) : fail(e))
      req.on('timeout', () => req.destroy(new Error('Unable to connect to : ' + fileUrl)))
      req.end()
    } catch (e) {
      reject(e)
    }
  },

  downloadFile = (fileUrl, filePath, onProgress) => {
    return new Promise((resolve, reject) => {
      if (fs.existsSync(filePath)) {
        fs.rmSync(filePath)
      }
      downloadRangeFile(fileUrl, filePath, resolve, reject, onProgress, 0)
    })
  },

  requestData = (urlData, header) => {
    return new Promise((resolve, reject) => {
      const
        isHttps = urlData.substring(0, 6) === 'https:',
        request = isHttps ? requestHttps : requestHttp,
        req = request(
          urlData,
          {
            method: 'GET',
            rejectUnauthorized: false,
            timeout: 5000,
            headers: {
              ...defaultHeader,
              ...header
            }
          },
          res => {
            // the connect timeout no longer applies, but errors still do: a connection reset while the body
            // is read (ECONNRESET) used to be an uncaught exception that showed a crash dialog
            req.removeAllListeners('timeout')
            res.on('error', (e) => reject(e))
            res.on('aborted', () => reject(new Error('Connection reset : ' + urlData)))

            if (res.statusCode < 200 || res.statusCode >= 400) {
              res.resume()
              return reject(new Error('statusCode=' + res.statusCode + ' : ' + urlData))
            }

            if (res.statusCode >= 300 && res.statusCode < 400) {
              if (typeof res.headers['location'] === 'string' && res.headers['location'] !== urlData) {
                return requestData(
                  res.headers['location'].startsWith('/') ?
                    new URL(urlData).origin + res.headers['location'] :
                    res.headers['location'],
                  header
                )
                  .then((buffer) => resolve(buffer))
                  .catch((e) => reject(e))
              } else {
                return reject(new Error('statusCode=' + res.statusCode + ' : ' + urlData))
              }
            }

            let data = []
            res.on('data', (d) => {
              data.push(d)
            })
            res.on('end', () => {
              try {
                resolve(Buffer.concat(data))
              } catch (e) {
                reject(e)
              }
            })
          }
        )
      req.on('error', e => {
        reject(e)
      })
      req.on('timeout', () => {
        reject(new Error('Unable to connect to : ' + urlData))
      })
      req.end()
    })
  },
  requestJson = (urlJson, header) => {
    return requestData(
      urlJson,
      {
        ...header,
        'Accept': 'application/json',
        'Access-Control-Max-Age': '1800',
      }
    )
      .then(data => JSON.parse(data.toString('utf-8')))
  },
  requestJsonOrXml = (urlJsonXml, header) => {
    return new Promise((resolve, reject) => {
      requestData(
        urlJsonXml,
        {
          ...header,
          'Accept': 'application/json, text/xml, application/xml',
          'Access-Control-Max-Age': '1800',
        }
      )
        .then(data => {
          const utf8String = data.toString('utf-8')
          try {
            resolve(JSON.parse(utf8String))
          } catch (ignored) {
            try {
              parseString(utf8String, function (err, result) {
                if (err) {
                  return reject(err)
                }
                resolve(result)
              })
            } catch (e) {
              reject(e)
            }
          }
        })
        .catch((e) => reject(e))
    })
  }

export {requestData, requestJson, requestJsonOrXml, downloadFile}
