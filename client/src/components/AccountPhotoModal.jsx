import { useRef, useState } from 'react';
import { photosApi } from '../api/photos.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { useToast } from '../hooks/useToast.jsx';
import { errorMessage } from '../utils/messages.js';
import { PHOTO_TYPES, checkPhotoFile } from '../validation/photo.js';
import { Avatar } from './Avatar.jsx';
import { Modal } from './Modal.jsx';

/**
 * Add, replace or remove an account's profile photo. The photo is optional:
 * without one, everyone sees the person's initials.
 * target = the account to change; when it is the signed-in user, the topbar updates too.
 */
export function AccountPhotoModal({ open, target, onClose, onSaved }) {
  const { user: me, updateUser } = useAuth();
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(null);
  if (!target) return null;
  const person = current?.id === target.id ? current : target;
  const isMe = target.id === me.id;

  async function run(action, message) {
    setBusy(true);
    try {
      const result = await action();
      const updated = result.user ?? result;
      setCurrent(updated);
      if (isMe) updateUser(updated);
      onSaved?.(updated);
      toast(message);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  function pick(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const problem = checkPhotoFile(file);
    if (problem) { toast(problem, 'error'); return; }
    run(() => (isMe ? photosApi.setMyPhoto(file) : photosApi.setUserPhoto(target.id, file)),
      person.photo_url ? 'Đã đổi ảnh đại diện.' : 'Đã thêm ảnh đại diện.');
  }

  function remove() {
    if (!window.confirm('Xóa ảnh đại diện? Mọi người sẽ thấy chữ viết tắt tên thay cho ảnh.')) return;
    run(() => (isMe ? photosApi.removeMyPhoto() : photosApi.removeUserPhoto(target.id)), 'Đã xóa ảnh đại diện.');
  }

  const close = () => { setCurrent(null); onClose(); };
  const who = target.role === 'relative'
    ? 'Ảnh chỉ nhân viên trung tâm nhìn thấy. Người thân khác không xem được.'
    : 'Ảnh hiển thị cho nhân viên và cho gia đình của người cao tuổi bạn phụ trách, để họ biết ai đang chăm sóc người thân.';

  return (
    <Modal open={open} title={isMe ? 'Ảnh đại diện của bạn' : `Ảnh đại diện: ${target.full_name}`} onClose={close}>
      <div className="account-photo">
        <Avatar name={person.full_name} src={person.photo_url} size="xl" />
        <div>
          <p className="small muted">{who} Không bắt buộc: không có ảnh thì hiện chữ viết tắt tên.</p>
          <input ref={input} type="file" accept={PHOTO_TYPES.join(',')} hidden onChange={pick} />
          <div className="row-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => input.current.click()}>
              {busy ? 'Đang tải…' : person.photo_url ? 'Đổi ảnh' : 'Chọn ảnh'}
            </button>
            {person.photo_url && <button type="button" className="btn btn-link danger" disabled={busy} onClick={remove}>Xóa ảnh</button>}
          </div>
          <p className="small muted">JPG, PNG hoặc WebP, tối đa 10 MB. Ảnh được cắt vuông.</p>
        </div>
      </div>
    </Modal>
  );
}
