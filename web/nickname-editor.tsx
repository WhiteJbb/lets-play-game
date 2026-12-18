import { useEffect, useState } from "react";
import { Pencil, Check } from "lucide-react";
import "./nickname-editor.css";

export default function NicknameEditor({
  displayName,
  onSaved,
}: {
  displayName: string;
  onSaved: (name: string) => void;
}) {
  const [draft, setDraft] = useState(displayName);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(displayName);
  }, [displayName, editing]);
  async function save() {
    if (busy) return;
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      const response = await fetch("/api/account/nickname", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: draft }),
        signal: AbortSignal.timeout(8000),
      });
      const result = (await response.json()) as {
        displayName?: string;
        error?: string;
      };
      if (!response.ok || !result.displayName)
        throw Error(result.error ?? "저장하지 못했어요.");
      onSaved(result.displayName);
      setEditing(false);
      setMessage("닉네임을 저장했어요.");
    } catch (e) {
      setError(true);
      setMessage(e instanceof Error ? e.message : "저장하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }
  const length = [...draft.trim().normalize("NFC")].length;
  return (
    <section className="nicknameEditor" aria-label="프로필 닉네임">
      <div>
        <small>TABLE NAME</small>
        <h3>{displayName}</h3>
        <p>
          새로운 방을 만들거나 들어갈 때 사용하는 이름이에요. 로그인 아이디는
          그대로예요.
        </p>
      </div>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            프로필 닉네임
            <input
              className="sheetField"
              autoComplete="nickname"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              required
              maxLength={40}
              disabled={busy}
              aria-describedby="nickname-length"
              aria-invalid={length > 10 || undefined}
            />
          </label>
          <p id="nickname-length" role={length > 10 ? "alert" : undefined}>
            닉네임 1~10자 · {length} / 10자
            {length > 10 ? " (10자 이하로 줄여 주세요.)" : ""}
          </p>
          <div>
            <button
              className="sheetAction"
              disabled={busy || !draft.trim() || length > 10}
            >
              <Check size={16} /> 저장
            </button>
            <button
              type="button"
              className="rankSecondary"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setMessage("");
              }}
            >
              취소
            </button>
          </div>
        </form>
      ) : (
        <button
          className="rankSecondary"
          type="button"
          onClick={() => {
            setEditing(true);
            setMessage("");
          }}
        >
          <Pencil size={16} /> 닉네임 변경
        </button>
      )}
      {message && <p role={error ? "alert" : "status"}>{message}</p>}
    </section>
  );
}
