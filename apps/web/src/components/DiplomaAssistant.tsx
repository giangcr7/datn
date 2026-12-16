"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "antd";
import type { TextAreaRef } from "antd/es/input/TextArea";
import {
  BulbOutlined,
  CloseOutlined,
  CommentOutlined,
  DeleteOutlined,
  ExportOutlined,
  LockOutlined,
  SendOutlined,
} from "@ant-design/icons";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
  canAccessWorkspacePath,
  type WorkspaceUser,
} from "@/lib/workspace-access";
import {
  assistantEvent,
  type AssistantAnswer,
  type AssistantContext,
} from "@/lib/diploma-assistant";
import styles from "./DiplomaAssistant.module.css";

type ChatEntry =
  | { id: number; role: "user"; question: string; time: string }
  | { id: number; role: "assistant"; result: AssistantAnswer; time: string };

function currentClock() {
  try {
    return new Date().toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function DiplomaAssistant() {
  const { data: session, status } = useSession();
  const user = (session as { error?: string } | null)?.error
    ? undefined
    : (session?.user as WorkspaceUser | undefined);
  const staff =
    status === "authenticated" &&
    !user?.mustChangePassword &&
    canAccessWorkspacePath(user, "/import");
  const identity = status + ":" + (user?.id || "public") + ":" + staff;
  const [open, setOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [context, setContext] = useState<AssistantContext>();
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<TextAreaRef>(null);
  const bottom = useRef<HTMLDivElement>(null);

  function cancel() {
    sequence.current++;
    controller.current?.abort();
    controller.current = null;
    setLoading(false);
  }

  function closeChat() {
    cancel();
    setOpen(false);
    launcher.current?.focus();
  }

  function reset() {
    cancel();
    setEntries([]);
    setSuggestionsOpen(false);
    setContext(undefined);
    setQuestion("");
    setError("");
  }

  useEffect(() => {
    sequence.current++;
    controller.current?.abort();
    setEntries([]);
    setSuggestionsOpen(false);
    setContext(undefined);
    setQuestion("");
    setError("");
    setLoading(false);
  }, [identity]);

  useEffect(
    () => () => {
      sequence.current++;
      controller.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKeyDown = (event: Event) => {
      if ((event as KeyboardEvent).key === "Escape") {
        event.preventDefault();
        sequence.current++;
        controller.current?.abort();
        controller.current = null;
        setLoading(false);
        setOpen(false);
        launcher.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    const onExplain = (event: Event) => {
      if (!staff || !(event instanceof CustomEvent)) return;
      const detail = event.detail as AssistantContext | undefined;
      if (detail?.type !== "registry-issues" || !Array.isArray(detail.codes))
        return;
      const codes = [
        ...new Set(
          detail.codes.filter(
            (code) =>
              typeof code === "string" && /^[A-Z][A-Z0-9_]{0,63}$/.test(code),
          ),
        ),
      ].slice(0, 8);
      if (!codes.length) return;
      sequence.current++;
      controller.current?.abort();
      setLoading(false);
      setError("");
      setSuggestionsOpen(false);
      setContext({ type: "registry-issues", codes });
      setQuestion(
        "Giải thích các lỗi kiểm tra dữ liệu đã chọn và hướng dẫn xử lý.",
      );
      setOpen(true);
    };
    window.addEventListener(assistantEvent, onExplain);
    return () => window.removeEventListener(assistantEvent, onExplain);
  }, [staff]);

  useEffect(() => {
    if (open) {
      bottom.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [entries, loading, open]);

  function chooseSuggestion(nextQuestion: string) {
    setQuestion(nextQuestion);
    setContext(undefined);
    setSuggestionsOpen(false);
    input.current?.focus();
  }

  async function sendQuestion(
    rawQuestion: string,
    activeContext?: AssistantContext,
    clearInputOnSuccess = true,
  ) {
    const currentQuestion = rawQuestion.trim();
    if (
      !currentQuestion ||
      currentQuestion.length > 800 ||
      loading ||
      (controller.current && !controller.current.signal.aborted)
    )
      return;
    cancel();
    const requestId = sequence.current;
    const activeController = new AbortController();
    controller.current = activeController;
    const sentTime = currentClock();
    setLoading(true);
    setSuggestionsOpen(false);
    setError("");
    setEntries((current) => [
      ...current.slice(-10),
      { id: requestId, role: "user", question: currentQuestion, time: sentTime },
    ]);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: currentQuestion,
          ...(activeContext ? { context: activeContext } : {}),
        }),
        signal: activeController.signal,
        cache: "no-store",
      });
      const result = await response.json();
      if (sequence.current !== requestId || activeController.signal.aborted)
        return;
      if (!response.ok || !result.success)
        throw new Error(
          result.error || "Trợ lý chưa thể trả lời. Vui lòng thử lại.",
        );
      setEntries((current) => [
        ...current,
        {
          id: requestId + 0.5,
          role: "assistant",
          result,
          time: currentClock(),
        },
      ]);
      if (clearInputOnSuccess) setQuestion("");
      setContext(undefined);
    } catch (failure) {
      if (sequence.current !== requestId || activeController.signal.aborted)
        return;
      setError(
        failure instanceof Error
          ? failure.message
          : "Không thể kết nối trợ lý. Vui lòng thử lại.",
      );
    } finally {
      if (sequence.current === requestId) {
        controller.current = null;
        setLoading(false);
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendQuestion(question, context, true);
  }

  const suggestions = [
    "Tra cứu cần nhập những gì?",
    "Xác thực PDF và mã QR như thế nào?",
    "Đăng nhập và tải PDF ở đâu?",
    "Vì sao tra cứu không tìm thấy văn bằng?",
    ...(staff
      ? ["Ngành chưa được ánh xạ là gì?", "Hướng dẫn kiểm tra dữ liệu hồ sơ"]
      : []),
  ];

  const welcomeMessage = staff
    ? "Chào anh/chị! 👋 Em là Trợ lý văn bằng ĐH Thủy Lợi. Anh/chị cần trao đổi về quy trình phát hành, giải thích mã lỗi kiểm tra dữ liệu hay tra cứu văn bằng cứ nhắn tự nhiên cho em nhé!"
    : "Chào bạn! 👋 Mình là Trợ lý văn bằng ĐH Thủy Lợi. Bạn cần hướng dẫn tra cứu văn bằng, kiểm tra file PDF/mã QR hay đăng nhập tải bằng cứ nhắn cho mình nhé!";

  return (
    <>
      <button
        ref={launcher}
        type="button"
        className={open ? styles.launcherHidden : styles.launcher}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Mở Trợ lý văn bằng"
        onClick={() => setOpen(true)}
      >
        <span className={styles.launcherIcon} aria-hidden="true">
          <CommentOutlined />
          <span className={styles.launcherDot} />
        </span>
        <span className={styles.launcherLabel}>Trợ lý văn bằng</span>
      </button>

      <dialog
        open={open}
        aria-label="Trợ lý văn bằng"
        className={styles.chatWindow}
      >
        <header className={styles.header}>
          <div className={styles.headerProfile}>
            <div className={styles.avatarWrap} aria-hidden="true">
              <span className={styles.avatarBadge}>TL</span>
              <span className={styles.onlineDot} />
            </div>
            <div className={styles.headerMeta}>
              <strong className={styles.headerTitle}>Trợ lý văn bằng</strong>
              <span className={styles.headerStatus}>
                Đang hoạt động · Hỗ trợ trực tuyến
              </span>
            </div>
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Xóa nội dung chat"
              title="Làm mới cuộc trò chuyện"
              onClick={reset}
            >
              <DeleteOutlined />
            </button>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Đóng khung chat"
              title="Thu nhỏ"
              onClick={closeChat}
            >
              <CloseOutlined />
            </button>
          </div>
        </header>

        <details className={styles.privacyBar}>
          <summary>
            <LockOutlined aria-hidden="true" />
            <span>Quyền riêng tư · Trò chuyện tạm thời, không lưu hồ sơ</span>
          </summary>
          <p>
            Nội dung chat chỉ giữ tạm trên phiên hiện tại. AI bên ngoài (khi bật)
            chỉ diễn đạt lại tài liệu hướng dẫn nội bộ, không nhận nguyên văn câu
            hỏi, tài khoản hay dữ liệu văn bằng cá nhân.
          </p>
        </details>

        <div
          className={styles.messages}
          role="log"
          aria-label="Nội dung trao đổi"
          aria-live="polite"
          aria-relevant="additions"
        >
          <div className={styles.botRow}>
            <div className={styles.messageAvatar} aria-hidden="true">
              TL
            </div>
            <div className={styles.botStack}>
              <div className={styles.botBubble}>
                <p>{welcomeMessage}</p>
              </div>
            </div>
          </div>

          {!entries.length && (
            <section
              className={styles.initialSuggestions}
              aria-label="Gợi ý câu hỏi"
            >
              <span className={styles.suggestionCaption}>
                Chọn nhanh chủ đề bạn quan tâm:
              </span>
              <div className={styles.chipList}>
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className={styles.quickChip}
                    disabled={loading}
                    onClick={() => sendQuestion(suggestion, undefined, false)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </section>
          )}

          {entries.map((entry) =>
            entry.role === "user" ? (
              <article key={entry.id} className={styles.userRow}>
                <div className={styles.userStack}>
                  <div className={styles.userBubble}>
                    <p>{entry.question}</p>
                  </div>
                  {entry.time && (
                    <span className={styles.timestamp}>{entry.time}</span>
                  )}
                </div>
              </article>
            ) : (
              <article key={entry.id} className={styles.botRow}>
                <div className={styles.messageAvatar} aria-hidden="true">
                  TL
                </div>
                <div className={styles.botStack}>
                  <div
                    className={
                      entry.result.steps.length
                        ? styles.botBubbleGroupedTop
                        : styles.botBubble
                    }
                  >
                    <p>{entry.result.answer}</p>
                  </div>

                  {!!entry.result.steps.length && (
                    <div className={styles.stepsBubble}>
                      <span className={styles.stepsHeading}>
                        Các bước thao tác nhanh:
                      </span>
                      <ol className={styles.stepsList}>
                        {entry.result.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {!!entry.result.sources.length && (
                    <nav
                      aria-label="Chức năng và hướng dẫn liên quan"
                      className={styles.sourcePills}
                    >
                      {entry.result.sources.map((source) => (
                        <Link
                          key={source.id}
                          href={source.href}
                          className={styles.sourcePill}
                          onClick={() => {
                            cancel();
                            setOpen(false);
                          }}
                        >
                          <span>{source.title}</span>
                          <ExportOutlined aria-hidden="true" />
                        </Link>
                      ))}
                    </nav>
                  )}

                  <span
                    className={styles.timestamp}
                    title={
                      entry.result.mode === "ai"
                        ? "AI diễn giải từ hướng dẫn nội bộ"
                        : "Hướng dẫn hệ thống · Không dùng phản hồi AI"
                    }
                  >
                    {entry.time ? entry.time + " · " : ""}
                    {entry.result.mode === "ai"
                      ? "AI hỗ trợ từ tài liệu trường"
                      : "Phản hồi tự động"}
                  </span>
                </div>
              </article>
            ),
          )}

          {loading && (
            <div role="status" className={styles.botRow}>
              <div className={styles.messageAvatar} aria-hidden="true">
                TL
              </div>
              <div className={styles.typingBubble} aria-label="Đang soạn trả lời">
                <span className={styles.typingDot} />
                <span className={styles.typingDot} />
                <span className={styles.typingDot} />
                <span className={styles.srOnly}>Đang soạn trả lời…</span>
              </div>
            </div>
          )}

          <div ref={bottom} />
        </div>

        <form className={styles.composer} onSubmit={submit}>
          {!!entries.length && (
            <section
              id="diploma-assistant-suggestions"
              className={styles.followUpTray}
              aria-label="Gợi ý câu hỏi tiếp theo"
              hidden={!suggestionsOpen}
            >
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className={styles.quickChip}
                  disabled={loading}
                  onClick={() => chooseSuggestion(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </section>
          )}

          {context && (
            <div className={styles.contextBanner}>
              <span>
                Đang đính kèm {context.codes.length} mã lỗi (không kèm dữ liệu
                cá nhân)
              </span>
              <button
                type="button"
                className={styles.clearContextBtn}
                onClick={() => setContext(undefined)}
              >
                Bỏ chọn
              </button>
            </div>
          )}

          {error && (
            <p role="alert" className={styles.errorBanner}>
              {error}
            </p>
          )}

          <div className={styles.composerBar}>
            {!!entries.length && (
              <button
                type="button"
                className={
                  suggestionsOpen
                    ? styles.ideaToggleActive
                    : styles.ideaToggle
                }
                aria-expanded={suggestionsOpen}
                aria-controls="diploma-assistant-suggestions"
                aria-label="Gợi ý câu hỏi"
                title="Gợi ý câu hỏi"
                onClick={() => setSuggestionsOpen((current) => !current)}
              >
                <BulbOutlined aria-hidden="true" />
              </button>
            )}

            <div className={styles.inputPill}>
              <label
                className={styles.srOnly}
                htmlFor="diploma-assistant-question"
              >
                Câu hỏi của anh/chị
              </label>
              <Input.TextArea
                id="diploma-assistant-question"
                ref={input}
                variant="borderless"
                className={styles.textarea}
                value={question}
                maxLength={800}
                enterKeyHint="send"
                autoSize={{ minRows: 1, maxRows: 4 }}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key !== "Enter" ||
                    event.shiftKey ||
                    event.ctrlKey ||
                    event.altKey ||
                    event.metaKey ||
                    event.nativeEvent.isComposing ||
                    event.nativeEvent.keyCode === 229
                  )
                    return;
                  event.preventDefault();
                  if (!event.repeat && !loading)
                    event.currentTarget.form?.requestSubmit();
                }}
                placeholder="Nhắn tin cho Trợ lý văn bằng..."
                disabled={loading}
              />
              {question.length >= 650 && (
                <span className={styles.charCount}>{question.length}/800</span>
              )}
            </div>

            {loading ? (
              <Button
                htmlType="button"
                className={styles.stopButton}
                onClick={cancel}
              >
                Dừng trả lời
              </Button>
            ) : (
              <Button
                type="primary"
                htmlType="submit"
                className={styles.sendButton}
                icon={<SendOutlined />}
                aria-label="Gửi tin nhắn"
                disabled={!question.trim()}
              />
            )}
          </div>

          <span className={styles.shortcutHint}>
            Enter để gửi · Shift+Enter để xuống dòng
          </span>
        </form>
      </dialog>
    </>
  );
}
