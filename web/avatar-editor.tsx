import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { avatarPath, SeatAvatar } from "./seat-avatar.tsx";
import "./avatar-editor.css";

const supported = new Set(["image/png", "image/jpeg", "image/webp"]);
const pickLimit = 12 * 1024 * 1024;
const output = 256;
type Draft = { blob: Blob; preview: string };
const fileError = "열 수 없는 이미지예요. 다른 사진을 골라 주세요.";

async function encode(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    if (
      bitmap.width < 8 ||
      bitmap.height < 8 ||
      bitmap.width * bitmap.height > 40_000_000
    )
      throw Error(fileError);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = output;
    const draw = canvas.getContext("2d", { alpha: false });
    if (!draw) throw Error(fileError);
    const side = Math.min(bitmap.width, bitmap.height);
    draw.fillStyle = "#eef0e7";
    draw.fillRect(0, 0, output, output);
    draw.imageSmoothingQuality = "high";
    draw.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      output,
      output,
    );
    // Flatten visible pixels only; the original file and EXIF are never sent.
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(Error(fileError))),
        "image/webp",
        0.88,
      ),
    );
  } finally {
    bitmap.close();
  }
}

export default function AvatarEditor({
  avatar,
  onSaved,
}: {
  avatar?: string | null;
  onSaved: (avatar: string | null) => void;
}) {
  const chooser = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const sequence = useRef(0);
  const alive = useRef(true);
  const pending = useRef<AbortController | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>();
  const [stage, setStage] = useState<"idle" | "preparing" | "saving">("idle");
  const [note, setNote] = useState<{ text: string; error?: boolean }>();
  const photo = avatarPath(avatar);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      sequence.current++;
      pending.current?.abort();
    };
  }, []);
  useEffect(
    () => () => {
      if (draft) URL.revokeObjectURL(draft.preview);
    },
    [draft],
  );

  async function pick(file: File | undefined) {
    if (!file) return;
    const attempt = ++sequence.current;
    setNote(undefined);
    setDraft(undefined);
    if (!supported.has(file.type)) {
      setNote({ text: "PNG, JPG, WebP 사진만 사용할 수 있어요.", error: true });
      return;
    }
    if (file.size === 0 || file.size > pickLimit) {
      setNote({ text: "12 MB 이하의 사진을 골라 주세요.", error: true });
      return;
    }
    setStage("preparing");
    try {
      const blob = await encode(file);
      if (attempt !== sequence.current || !alive.current) return;
      setDraft({ blob, preview: URL.createObjectURL(blob) });
    } catch {
      if (attempt === sequence.current && alive.current)
        setNote({ text: fileError, error: true });
    } finally {
      if (attempt === sequence.current && alive.current) setStage("idle");
    }
  }

  async function write(remove: boolean) {
    if (stage !== "idle" || pending.current || (!remove && !draft)) return;
    const controller = new AbortController();
    pending.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 9000);
    setStage("saving");
    setNote(undefined);
    try {
      const response = await fetch("/api/account/avatar", {
        method: remove ? "DELETE" : "POST",
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
        ...(remove || !draft
          ? {}
          : { headers: { "Content-Type": draft.blob.type }, body: draft.blob }),
      });
      if (!response.ok) throw new Error();
      const reply = (await response.json()) as { avatar?: unknown };
      const url = avatarPath(reply.avatar);
      if ((!remove && !url) || (remove && reply.avatar !== null))
        throw new Error();
      if (!alive.current) return;
      onSaved(url ?? null);
      setDraft(undefined);
      setNote({
        text: remove ? "기본 프로필로 바꿨어요." : "프로필 사진을 저장했어요.",
      });
      requestAnimationFrame(() =>
        chooseButton.current?.focus({ preventScroll: true }),
      );
    } catch {
      if (alive.current)
        setNote({
          text: remove
            ? "사진을 지우지 못했어요. 다시 시도해 주세요."
            : "사진을 저장하지 못했어요. 다시 시도해 주세요.",
          error: true,
        });
    } finally {
      window.clearTimeout(timer);
      pending.current = undefined;
      if (alive.current) setStage("idle");
    }
  }

  return (
    <section className="avatarEditor" aria-label="프로필 사진">
      <SeatAvatar
        avatar={photo}
        preview={draft?.preview}
        className="accountPhoto"
        label="프로필 사진 미리보기"
      />
      <div className="avatarEditorBody">
        <p className="avatarEditorTitle">프로필 사진</p>
        <p className="avatarEditorHelp">
          {draft
            ? "친구 목록과 대기실에서 이 모습으로 보여요."
            : "수락한 친구와 같은 방의 로그인한 사람에게 보여요."}
        </p>
        <div className="avatarControls">
          <input
            type="file"
            hidden
            aria-label="프로필 사진 파일"
            accept="image/png,image/jpeg,image/webp"
            ref={chooser}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void pick(file);
            }}
          />
          <button
            type="button"
            ref={chooseButton}
            className="rankSecondary"
            disabled={stage !== "idle"}
            onClick={() => chooser.current?.click()}
          >
            <Camera size={15} aria-hidden="true" />{" "}
            {draft ? "다른 사진" : photo ? "사진 변경" : "사진 추가"}
          </button>
          {draft ? (
            <>
              <button
                className="sheetAction"
                type="button"
                disabled={stage !== "idle"}
                onClick={() => void write(false)}
              >
                {stage === "saving" ? "저장 중…" : "사진 저장"}
              </button>
              <button
                className="rankSecondary"
                type="button"
                disabled={stage !== "idle"}
                onClick={() => {
                  setDraft(undefined);
                  setNote(undefined);
                  chooseButton.current?.focus({ preventScroll: true });
                }}
              >
                취소
              </button>
            </>
          ) : (
            photo && (
              <button
                className="rankSecondary"
                type="button"
                disabled={stage !== "idle"}
                onClick={() => void write(true)}
              >
                <Trash2 size={15} aria-hidden="true" />{" "}
                {stage === "saving" ? "지우는 중…" : "사진 삭제"}
              </button>
            )
          )}
        </div>
        {stage === "preparing" && (
          <p className="avatarEditorHelp" role="status">
            사진을 준비하고 있어요…
          </p>
        )}
        {note && (
          <p
            className={note.error ? "rankError" : "avatarEditorHelp"}
            role={note.error ? "alert" : "status"}
          >
            {note.text}
          </p>
        )}
      </div>
    </section>
  );
}
