import { useState } from 'react';
import { Modal } from '../../components/Modal.jsx';
import { formatDate } from '../../utils/labels.js';

/**
 * Photo updates for the family, newest first, as a timeline.
 *
 * Props:
 *   items: [{ id, url, caption, createdAt }] from GET /api/family/residents/:id
 *          (the server only sends them to relatives with full access AND photo consent)
 */
export default function PhotoTimeline({ items }) {
  // The photo shown large in a dialog, or null when the dialog is closed.
  const [selected, setSelected] = useState(null);

  return (
    <div className="card">
      <h2 className="h2">Ảnh sinh hoạt</h2>

      {items.length === 0 ? (
        <p className="muted">Trung tâm chưa đăng ảnh nào.</p>
      ) : (
        <ol className="photo-timeline">
          {items.map((photo) => (
            <li key={photo.id}>
              <time className="photo-timeline-date" dateTime={photo.createdAt}>{formatDate(photo.createdAt)}</time>
              <button type="button" className="photo-timeline-image" onClick={() => setSelected(photo)}>
                <img src={photo.url} alt={photo.caption || 'Ảnh sinh hoạt'} loading="lazy" />
              </button>
              {photo.caption && <p>{photo.caption}</p>}
            </li>
          ))}
        </ol>
      )}

      <Modal open={selected !== null} title={selected ? formatDate(selected.createdAt) : ''} onClose={() => setSelected(null)}>
        {selected && (
          <figure className="photo-viewer">
            <img src={selected.url} alt={selected.caption || 'Ảnh sinh hoạt'} />
            {selected.caption && <figcaption>{selected.caption}</figcaption>}
          </figure>
        )}
      </Modal>
    </div>
  );
}
