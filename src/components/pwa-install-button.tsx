"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

let appInstalled = false;

function isInstalled() {
  return appInstalled
    || window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function subscribeToInstalled(callback: () => void) {
  const displayMode = window.matchMedia("(display-mode: standalone)");
  const handleInstalled = () => {
    appInstalled = true;
    callback();
  };
  displayMode.addEventListener("change", callback);
  window.addEventListener("appinstalled", handleInstalled);
  return () => {
    displayMode.removeEventListener("change", callback);
    window.removeEventListener("appinstalled", handleInstalled);
  };
}

export function PwaInstallButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [error, setError] = useState("");
  const installed = useSyncExternalStore(subscribeToInstalled, isInstalled, () => false);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setInstructionsOpen(false);
    };

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function installApp() {
    setError("");
    if (!installPrompt) {
      setInstructionsOpen(true);
      return;
    }

    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
    } catch {
      setError("L’installation n’a pas pu démarrer. Essayez depuis le menu de votre navigateur.");
    }
  }

  if (installed) return null;

  return (
    <>
      <button className="install-app-button" type="button" onClick={() => void installApp()}>
        <Download size={15} />
        <span>Installer l’app</span>
      </button>
      {error ? <span className="install-app-error" role="alert">{error}</span> : null}
      {instructionsOpen ? (
        <div className="install-dialog-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setInstructionsOpen(false);
        }}>
          <section className="install-dialog" role="dialog" aria-modal="true" aria-labelledby="install-dialog-title">
            <button className="install-dialog-close" type="button" aria-label="Fermer" onClick={() => setInstructionsOpen(false)}><X size={18} /></button>
            <p className="eyebrow">QUOTIDIEN SUR VOTRE TÉLÉPHONE</p>
            <h2 id="install-dialog-title">Installer l’application</h2>
            <p>Quotidien utilise une connexion Internet et conserve vos données dans votre espace en ligne.</p>
            <ol>
              <li><strong>iPhone ou iPad :</strong> touchez Partager dans Safari, puis « Sur l’écran d’accueil ».</li>
              <li><strong>Android :</strong> ouvrez le menu de Chrome, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</li>
            </ol>
            <button className="primary-button" type="button" onClick={() => setInstructionsOpen(false)}>Compris</button>
          </section>
        </div>
      ) : null}
    </>
  );
}
