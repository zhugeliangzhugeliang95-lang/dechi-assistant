import { useEffect, useRef, useState } from 'react'
import { ImagePlus, X } from 'lucide-react'
import { redact } from '../shared/domain'
import { decodePhoto } from './photoFiles'
import { Feedback, message } from './ui'

export default function PhotoObservation({
  onUse,
  onClose,
}: {
  onUse: (text: string) => void
  onClose: () => void
}) {
  const [consent, setConsent] = useState(false),
    [photo, setPhoto] = useState(''),
    [detail, setDetail] = useState(''),
    [caption, setCaption] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const serial = useRef(0)
  useEffect(
    () => () => {
      serial.current++
    },
    [],
  )
  return (
    <section className="photo-observation">
      <div className="panel-title">
        <h3>看一张无字照片</h3>
        <button className="text-link" aria-label="关闭照片观察" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <p>照片只在此页临时查看。你记录可见的物件或动作，之后可以核对要用的文字。</p>
      <label className="check-line">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            serial.current++
            setConsent(e.target.checked)
            setPhoto('')
            setDetail('')
            setCaption('')
            setError('')
            setBusy(false)
          }}
        />
        已获对方同意，在本机查看并记录这张照片。
      </label>
      {consent && (
        <>
          <label className="button secondary file-button">
            <ImagePlus size={16} />
            {busy ? '正在打开…' : '选择授权照片'}
            <input
              type="file"
              aria-label="选择授权照片"
              accept="image/jpeg,image/png"
              disabled={busy}
              onChange={async (e) => {
                const f = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!f) return
                const revision = ++serial.current
                setBusy(true)
                setError('')
                setPhoto('')
                setDetail('')
                setCaption('')
                try {
                  const img = await decodePhoto(f, 850)
                  if (revision === serial.current) setPhoto(img)
                } catch (err) {
                  if (revision === serial.current) setError(message(err))
                } finally {
                  if (revision === serial.current) setBusy(false)
                }
              }}
            />
          </label>
          {photo && (
            <>
              <img className="observed-photo" src={photo} alt="本次获授权、仅供核对的照片" />
              <label className="field">
                画面里看得到什么
                <textarea
                  value={detail}
                  maxLength={300}
                  placeholder="例如：桌上有滤杯，正在往咖啡粉上浇水。"
                  onChange={(e) => setDetail(e.target.value)}
                />
              </label>
              <label className="field">
                对方随图写的原话（选填）
                <input
                  value={caption}
                  maxLength={300}
                  onChange={(e) => setCaption(e.target.value)}
                />
              </label>
              <button
                className="button"
                disabled={!detail.trim()}
                onClick={() =>
                  onUse(
                    [
                      '画面记录：' + redact(detail.trim()),
                      ...(caption.trim() ? ['对方：' + redact(caption.trim())] : []),
                    ].join('\n'),
                  )
                }
              >
                加入待核对的素材
              </button>
            </>
          )}
        </>
      )}
      <Feedback error={error} />
    </section>
  )
}
