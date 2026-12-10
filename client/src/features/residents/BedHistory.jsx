import { roomsApi } from '../../api/rooms.js';
import { useFetch } from '../../hooks/useFetch.js';
import { ErrorState, Loading } from '../../components/StateViews.jsx';
import { PLACEMENT_END, formatDate } from '../../utils/labels.js';
import { errorMessage } from '../../utils/messages.js';

/** "Lịch sử giường": every bed a resident has had, newest first. */
export default function BedHistory({ residentId }) {
  const { data, loading, error, reload } = useFetch(() => roomsApi.history(residentId), [residentId]);

  if (loading && !data) return <Loading label="Đang tải lịch sử giường…" />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  return (
    <section className="bed-history">
      <h3>Lịch sử giường</h3>
      {data.length === 0 ? (
        <p className="muted">Chưa từng được xếp giường.</p>
      ) : (
        <ul>
          {data.map((h) => (
            <li key={h.id}>
              <strong>{h.bedCode}</strong>
              <span className="muted">
                {' '}· {formatDate(h.startAt)} → {h.endAt ? formatDate(h.endAt) : 'nay'}
                {h.endReason && ` · ${PLACEMENT_END[h.endReason]}`}
              </span>
              {h.genderWarning && <span className="pill pill-amber">Phòng có người khác giới</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
