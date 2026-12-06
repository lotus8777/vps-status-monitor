import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Key, Plus, Server, Trash2 } from 'lucide-react';
import { LangMode, NodeToken, SSOUser } from '../types';

interface JoinNodesPanelProps {
  ssoUser: SSOUser | null;
  authUrl: string;
  lang: LangMode;
  onBack: () => void;
}

export const JoinNodesPanel: React.FC<JoinNodesPanelProps> = ({
  ssoUser,
  authUrl,
  lang,
  onBack,
}) => {
  const zh = lang === 'zh';
  const [tokens, setTokens] = useState<NodeToken[]>([]);
  const [nodeId, setNodeId] = useState('');
  const [label, setLabel] = useState('');
  const [err, setErr] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const loadTokens = useCallback(async () => {
    const res = await fetch('./api/nodes/tokens');
    if (res.ok) {
      const data = await res.json();
      setTokens(data.tokens || []);
    }
  }, []);

  useEffect(() => {
    if (ssoUser) {
      loadTokens();
    }
  }, [ssoUser, loadTokens]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const res = await fetch('./api/nodes/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ node_id: nodeId.trim(), label: label.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || 'Failed to create token');
      return;
    }
    setNodeId('');
    setLabel('');
    loadTokens();
  };

  const handleRevoke = async (nid: string) => {
    await fetch(`./api/nodes/tokens?node_id=${encodeURIComponent(nid)}`, {
      method: 'DELETE',
    });
    loadTokens();
  };

  const baseUrl = window.location.href.split('#')[0].replace(/\/$/, '');

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-cyan-400/50 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {zh ? '返回节点总览' : 'All Nodes'}
        </button>
      </div>

      {!ssoUser ? (
        <div className="orbital-card rounded-2xl p-8 text-center space-y-4">
          <Key className="w-8 h-8 text-cyan-400 mx-auto" />
          <h1 className="font-display font-bold text-lg text-[var(--text-primary)]">
            {zh ? '登录后申请独立探针接入令牌' : 'Sign In to Connect Your VPS'}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
            {zh
              ? '使用 1x2y 统一账号登录后，可为你的第三方 VPS 生成单节点专属 Token 与一键安装命令，互不干扰。'
              : 'Sign in with your 1x2y ID to generate isolated per-node tokens and one-click Linux installer commands.'}
          </p>
          {authUrl && (
            <a
              href={`${authUrl}/#/login?return_to=${encodeURIComponent(window.location.href)}`}
              className="inline-flex items-center justify-center px-5 h-10 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
            >
              {zh ? '前往 1x2y 账号中心登录 / 注册' : 'Sign In / Register via 1x2y ID'}
            </a>
          )}
        </div>
      ) : (
        <>
          <form onSubmit={handleCreate} className="orbital-card rounded-2xl p-5 space-y-4">
            <div>
              <h1 className="font-display font-bold text-base text-[var(--text-primary)] flex items-center gap-2">
                <Server className="w-4 h-4 text-cyan-400" />
                {zh ? '创建第三方 VPS 独立接入节点' : 'Create Isolated VPS Node Token'}
              </h1>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                {zh
                  ? `当前账号：@${ssoUser.username} · 每个独立 Token 严格绑定对应节点 ID，无法覆盖其他节点。`
                  : `Signed in as @${ssoUser.username} · Each token is strictly scoped to its bound node ID.`}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input
                value={nodeId}
                onChange={(e) => setNodeId(e.target.value)}
                placeholder={zh ? '节点 ID (如 friend-jp-01)' : 'Node ID (e.g. friend-jp-01)'}
                className="h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono-num"
                required
              />
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={zh ? '节点别名 / 备注 (可选)' : 'Alias / Note (optional)'}
                className="h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {zh ? '生成专属安装命令' : 'Generate Token'}
              </button>
            </div>
            {err && <div className="text-xs text-rose-400">{err}</div>}
          </form>

          <div className="orbital-card rounded-2xl p-5 space-y-3">
            <h2 className="font-display font-semibold text-sm text-[var(--text-primary)]">
              {zh ? '我的接入令牌' : 'Active Node Tokens'} ({tokens.length})
            </h2>
            {tokens.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] py-4 text-center">
                {zh ? '尚未创建独立节点令牌' : 'No node tokens created yet'}
              </div>
            ) : (
              <div className="space-y-3">
                {tokens.map((tk) => {
                  const cmd = `curl -fsSL ${baseUrl}/install-agent.sh | sudo bash -s -- --server ${baseUrl} --token ${tk.token} --id ${tk.node_id} --alias ${tk.label || tk.node_id}`;
                  return (
                    <div
                      key={tk.node_id}
                      className="p-3.5 rounded-xl bg-[var(--bg-canvas)]/55 border border-[var(--border-subtle)] space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-mono-num flex items-center gap-2">
                          <span className="font-semibold text-cyan-300">{tk.node_id}</span>
                          {tk.label && <span className="text-[var(--text-muted)]">({tk.label})</span>}
                          <span className="text-[11px] text-[var(--text-muted)]">@{tk.owner_username}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(cmd);
                              setCopiedId(tk.node_id);
                              setTimeout(() => setCopiedId(''), 1800);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 cursor-pointer"
                          >
                            {copiedId === tk.node_id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {zh ? '复制安装命令' : 'Copy Install Cmd'}
                          </button>
                          <button
                            onClick={() => handleRevoke(tk.node_id)}
                            title={zh ? '吊销令牌' : 'Revoke'}
                            className="px-2 h-7 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <pre className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-mono-num text-[var(--text-secondary)] overflow-x-auto">
                        {cmd}
                      </pre>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
