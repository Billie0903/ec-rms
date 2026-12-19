import { useState } from 'react';
import { Modal } from '../../components/Modal.jsx';
import { formatDate } from '../../utils/labels.js';
import { downloadUrl, expiryLabel } from '../../utils/photoExpiry.js';

/**
 * Photo updates for the family, newest first, as a timeline.
 *
 * Props:
 *   items: [{ id, url, caption, createdAt, expiresAt }] from GET /api/family/residents/:id
 *          (the server only sends them to relatives with full access AND photo consent)
 *   keepDays: how long the center keeps photos (they are deleted after that)
 */
export default function PhotoTimeline({ items, keepDays = 7 }) {
  // The photo shown large in a dialog, or null when the dialog is closed.
  const [selected, setSelected] = useState(null);

  return (
    <div className="card">
      <h2 className="h2">Ảnh sinh hoạt</h2>
      <p className="muted small">Ảnh được lưu {keepDays} ngày rồi tự xóa. Bấm <strong>Tải ảnh về</strong> để giữ lại ảnh bạn thích.</p>

      {items.length === 0 ? (
        <p className="muted">Không có ảnh mới trong {keepDays} ngày qua.</p>
      ) : (
        <ol className="photo-timeline">
          {items.map((photo) => (
            <li key={photo.id}>
              <time className="photo-timeline-date" dateTime={photo.createdAt}>{formatDate(photo.createdAt)}</time>
              <button type="button" className="photo-timeline-image" onClick={() => setSelected(photo)}>
                <img src={photo.url} alt={photo.caption || 'Ảnh sinh hoạt'} loading="lazy" />
              </button>
              {photo.caption && <p>{photo.caption}</p>}
              <div className="photo-timeline-actions">
                <a className="btn btn-secondary btn-sm" href={downloadUrl(photo.url)} download>Tải ảnh về</a>
                <span className="muted small">{expiryLabel(photo.expiresAt)}</span>
              </div>
            </li>
          ))}
        </ol>
      )}

      <Modal open={selected !== null} title={selected ? formatDate(selected.createdAt) : ''} onClose={() => setSelected(null)}>
        {selected && (
          <figure className="photo-viewer">
            <img src={selected.url} alt={selected.caption || 'Ảnh sinh hoạt'} />
            {selected.caption && <figcaption>{selected.caption}</figcaption>}
            <a className="btn btn-primary" href={downloadUrl(selected.url)} download>Tải ảnh về</a>
          </figure>
        )}
      </Modal>
    </div>
  );
}
