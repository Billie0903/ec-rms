import { useRef, useState } from 'react';
import { photosApi } from '../../api/photos.js';
import { useToast } from '../../hooks/useToast.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { errorMessage } from '../../utils/messages.js';
import { PHOTO_TYPES, checkPhotoFile } from '../../validation/photo.js';

/** Resident photo in the detail page header, with upload / replace / remove for staff. */
export default function ProfilePhoto({ resident, readOnly, onChange }) {
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  async function run(action, message) {
    setBusy(true);
    try { onChange(await action()); toast(message); } catch (err) { toast(errorMessage(err), 'error'); } finally { setBusy(false); }
  }

  function pick(e) {
    const file = e.target.files[0];
    e.target.value = ''; // allow choosing the same file again
    if (!file) return;
    const problem = checkPhotoFile(file);
    if (problem) { toast(problem, 'error'); return; }
    run(() => photosApi.setProfilePhoto(resident.id, file), resident.photoUrl ? 'Đã đổi ảnh đại diện.' : 'Đã thêm ảnh đại diện.');
  }

  return (
    <div className="profile-photo">
      <Avatar name={resident.fullName} src={resident.photoUrl} size="xl" />
      {!readOnly && (
        <div className="profile-photo-actions">
          <input ref={input} type="file" accept={PHOTO_TYPES.join(',')} hidden onChange={pick} />
          <button type="button" className="btn btn-link" disabled={busy} onClick={() => input.current.click()}>
            {busy ? 'Đang tải…' : resident.photoUrl ? 'Đổi ảnh' : 'Thêm ảnh'}
          </button>
          {resident.photoUrl && !busy && (
            <button type="button" className="btn btn-link danger"
              onClick={() => window.confirm('Xóa ảnh đại diện?') && run(() => photosApi.removeProfilePhoto(resident.id), 'Đã xóa ảnh đại diện.')}>
              Xóa
            </button>
          )}
        </div>
      )}
    </div>
  );
}
