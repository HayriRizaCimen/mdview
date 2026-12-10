import * as vscode from 'vscode';
import { MdviewEditorProvider, openSource, VIEW_TYPE } from './preview.js';

export function activate(context: vscode.ExtensionContext): void {
  const provider = MdviewEditorProvider.register(context);

  // From the editor title bar VS Code passes the resource URI; from the
  // command palette there is none, so fall back to the focused editor.
  const targetUri = (arg: unknown): vscode.Uri | undefined =>
    arg instanceof vscode.Uri
      ? arg
      : (provider.activeDocument?.uri ?? vscode.window.activeTextEditor?.document.uri);

  context.subscriptions.push(
    vscode.commands.registerCommand('mdview.openSource', (arg?: unknown) => {
      const uri = targetUri(arg);
      return uri && openSource(uri);
    }),
    vscode.commands.registerCommand('mdview.openSourceToSide', (arg?: unknown) => {
      const uri = targetUri(arg);
      return uri && openSource(uri, true);
    }),
    vscode.commands.registerCommand('mdview.exportHtml', () => {
      if (!provider.requestExport()) void vscode.window.showInformationMessage('Önce bir mdview önizlemesi açın.');
    }),
    vscode.commands.registerCommand('mdview.openPreview', (arg?: unknown) => {
      const uri = arg instanceof vscode.Uri ? arg : vscode.window.activeTextEditor?.document.uri;
      return uri && vscode.commands.executeCommand('vscode.openWith', uri, VIEW_TYPE);
    }),
  );
}

export function deactivate(): void {}
