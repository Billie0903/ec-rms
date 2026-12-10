import { useState } from 'react';
import { Alert } from '../../components/StateViews.jsx';
import { errorMessage } from '../../utils/messages.js';
import './ai.css';

/**
 * A button that asks the server for an AI summary and shows it with a clear "written by AI" note.
 * run() returns { content, cached }.
 */
export function AiSummaryBox({ title, intro, buttonLabel, disclaimer, run, controls }) {
  const [state, setState] = useState({ busy: false, result: null, error: null });

  async function go() {
    setState({ busy: true, result: null, error: null });
    try { setState({ busy: false, result: await run(), error: null }); } catch (error) { setState({ busy: false, result: null, error }); }
  }

  return (
    <div className="card ai-box">
      <div className="section-header">
        <h2><span className="ai-mark" aria-hidden="true">✦</span> {title}</h2>
        <div className="header-actions">
          {controls}
          <button className="btn btn-primary" onClick={go} disabled={state.busy}>{state.busy ? 'AI đang viết…' : state.result ? 'Tạo lại' : buttonLabel}</button>
        </div>
      </div>
      {!state.result && !state.busy && !state.error && <p className="muted">{intro}</p>}
      {state.busy && <div className="ai-skeleton" aria-label="AI đang viết"><span /><span /><span /></div>}
      {state.error && <Alert>{errorMessage(state.error, { TOO_MANY_REQUESTS: 'Bạn đã tạo nhiều bản tóm tắt AI trong giờ này. Vui lòng thử lại sau.' })}</Alert>}
      {state.result && (
        <>
          <p className="ai-text">{state.result.content}</p>
          <p className="ai-note">{disclaimer}{state.result.cached && ' (Dùng lại bản đã tạo, vì dữ liệu chưa thay đổi.)'}</p>
        </>
      )}
    </div>
  );
}
