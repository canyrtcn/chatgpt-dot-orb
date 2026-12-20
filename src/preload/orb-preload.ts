import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type OrbSnapshot } from '../shared/types';

const orbApi = {
  getSnapshot: (): Promise<OrbSnapshot> =>
    ipcRenderer.invoke(IPC_CHANNELS.ORB_GET_SNAPSHOT),
  onStateUpdate: (callback: (snapshot: OrbSnapshot) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: OrbSnapshot) => {
      callback(snapshot);
    };
    ipcRenderer.on(IPC_CHANNELS.ORB_STATE_UPDATE, listener);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.ORB_STATE_UPDATE, listener);
    };
  },
  clickOrb: (): void => ipcRenderer.send(IPC_CHANNELS.ORB_CLICK),
  openContextMenu: (): void => ipcRenderer.send(IPC_CHANNELS.ORB_CONTEXT_MENU),
  dragStart: (): void => ipcRenderer.send(IPC_CHANNELS.ORB_DRAG_START),
  dragMove: (): void => ipcRenderer.send(IPC_CHANNELS.ORB_DRAG_MOVE),
  dragEnd: (): void => ipcRenderer.send(IPC_CHANNELS.ORB_DRAG_END),
  toggleMute: (): void => ipcRenderer.send(IPC_CHANNELS.ORB_HUD_TOGGLE_MUTE),
  endCall: (): void => ipcRenderer.send(IPC_CHANNELS.ORB_HUD_END_CALL),
  toggleDotWindow: (): void =>
    ipcRenderer.send(IPC_CHANNELS.ORB_HUD_TOGGLE_DOT_WINDOW),
};

contextBridge.exposeInMainWorld('dotOrb', orbApi);
