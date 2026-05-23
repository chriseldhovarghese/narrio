import { AnimatePresence, motion } from "framer-motion";
import { BookOpen } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChatPane } from "../components/create/ChatPane.js";
import { DocumentPane } from "../components/create/DocumentPane.js";
import { WelcomeTerminal } from "../components/create/WelcomeTerminal.js";
import { useGenerationChat } from "../hooks/useGenerationChat.js";
import "./create.css";

type CreateMode = "welcome" | "active";

interface CreateProps {
  authRequired?: boolean;
  onAuthRequired?: (mode?: "login" | "signup") => void;
}

export function Create({ authRequired = false, onAuthRequired }: CreateProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const sessionJobId = useMemo(
    () => (authRequired ? null : new URLSearchParams(location.search).get("session")),
    [authRequired, location.search]
  );
  const onJobId = useCallback(
    (jobId: string) => {
      const encoded = encodeURIComponent(jobId);
      if (location.pathname !== "/create" || location.search !== `?session=${encoded}`) {
        navigate(`/create?session=${encoded}`, { replace: true });
      }
    },
    [location.pathname, location.search, navigate]
  );
  const chat = useGenerationChat({ initialJobId: sessionJobId, onJobId });
  const [mode, setMode] = useState<CreateMode>(sessionJobId ? "active" : "welcome");

  // Transition out of welcome the moment a real user message lands.
  useEffect(() => {
    const hasRealMessage = chat.messages.some((message) => message.role === "user");
    if (hasRealMessage || chat.jobId !== null) setMode("active");
  }, [chat.messages, chat.jobId]);

  useEffect(() => {
    if (!sessionJobId && chat.jobId === null) setMode("welcome");
  }, [chat.jobId, sessionJobId]);

  const finalized = chat.jobStatus === "DONE" || chat.storyId !== null;

  return (
    <section className={`create-shell create-shell--${mode}`} aria-labelledby="create-title">
      {!chat.firebaseConfigured && (
        <p className="create-banner create-banner--error">
          Firebase is not configured. Set <code>VITE_FIREBASE_API_KEY</code> and the matching variables.
        </p>
      )}
      {chat.errorMessage && (
        <p className="create-banner create-banner--error">{chat.errorMessage}</p>
      )}

      <AnimatePresence mode="wait" initial={false}>
        {mode === "welcome" ? (
          <motion.div
            key="welcome"
            className="create-stage create-stage--welcome"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -24 }}
            transition={{ type: "spring", stiffness: 220, damping: 26 }}
          >
            <WelcomeTerminal
              onSend={async (text, file) => {
                await chat.sendMessage(text, file);
              }}
              authRequired={authRequired}
              onAuthRequired={() => onAuthRequired?.("login")}
              disabled={chat.status === "creating" || chat.status === "uploading"}
              errorMessage={chat.errorMessage}
            />
          </motion.div>
        ) : (
          <motion.div
            key="active"
            className="create-stage create-stage--active"
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 180, damping: 28 }}
          >
            <header className="create-active__header">
              <p className="eyebrow" id="create-title">Create</p>
              <h1>Shape the draft</h1>
            </header>

            <div className="create-active__grid">
              <div className="create-active__chat">
                <ChatPane
                  messages={chat.messages}
                  status={chat.status}
                  jobStatus={chat.jobStatus}
                  activity={chat.activity}
                  onSend={chat.sendMessage}
                />
              </div>
              <div className="create-active__document">
                <DocumentPane
                  draftDocument={chat.draftDocument}
                  previewSsml={chat.previewSsml}
                  jobStatus={chat.jobStatus}
                  saving={chat.status === "saving"}
                  building={chat.status === "building"}
                  publishing={chat.status === "publishing"}
                  onSavePreview={chat.savePreview}
                  onBuildPreview={chat.buildPreview}
                  onPublish={chat.publish}
                />
                {finalized && chat.storyId && (
                  <motion.div
                    className="create-active__handoff"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", stiffness: 220, damping: 24 }}
                    role="status"
                  >
                    <span>
                      Your story is in the library. Open the journey when its modules are ready.
                    </span>
                    <button
                      type="button"
                      className="create-active__listen"
                      onClick={() => {
                        navigate(`/stories/${chat.storyId}`);
                      }}
                    >
                      <BookOpen size={15} strokeWidth={1.8} aria-hidden="true" />
                      Open journey
                    </button>
                  </motion.div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
