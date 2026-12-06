export interface GeoInfo {
  country: string;
  country_code: string;
  region: string;
  city: string;
  isp: string;
  asn?: string;
  lat: number;
  lon: number;
  public_ipv4: string;
  public_ipv6: string;
}

export interface RouteInfo {
  ct?: string;
  cu?: string;
  cm?: string;
  transit?: string;
  asn?: string;
  summary?: string;
  updated_at?: number;
}

export interface SystemInfo {
  os_name: string;
  os_id: string;
  kernel: string;
  arch: string;
  cpu_model: string;
  cpu_cores: number;
  mem_total: number;
  swap_total: number;
  disk_total: number;
  agent_version: string;
}

export interface ServerMetrics {
  ts: number;
  cpu: number;
  load1: number;
  load5: number;
  load15: number;
  mem_used: number;
  mem_total: number;
  swap_used: number;
  swap_total: number;
  disk_used: number;
  disk_total: number;
  net_rx_speed: number;
  net_tx_speed: number;
  net_rx_total: number;
  net_tx_total: number;
  disk_read_speed: number;
  disk_write_speed: number;
  tcp_conns: number;
  udp_conns: number;
  processes: number;
  uptime: number;
}

export interface LatencySample {
  ts: number;
  rtt_ms: number;
  ok: boolean;
}

export interface LatencySummary {
  target: string;
  current_ms: number | null;
  ok: boolean;
  avg_ms: number | null;
  loss_pct: number;
  samples: LatencySample[];
}

export interface ServerNode {
  id: string;
  hostname: string;
  alias: string;
  name: string;
  custom_name: boolean;
  group_name: string;
  sort_order: number;
  online: boolean;
  last_seen: number;
  first_seen: number;
  geo: GeoInfo;
  system: SystemInfo;
  provider: string;
  custom_route: string;
  route?: RouteInfo;
  expiry: string;
  price: string;
  metrics: ServerMetrics;
  latency: LatencySummary[];
}

export interface FleetPoint {
  ts: number;
  rx_speed: number;
  tx_speed: number;
  online: number;
}

export interface FleetSnapshot {
  server_time: number;
  online_count: number;
  total_count: number;
  fleet_history: FleetPoint[];
  servers: ServerNode[];
}

export interface SiteConfig {
  site_title: string;
  site_subtitle: string;
  probe_targets_raw: string;
  probe_targets: { name: string; host: string; port: number }[];
  show_ip: boolean;
}

export interface ResourceHistoryPoint {
  ts: number;
  cpu: number;
  load1: number;
  mem_used: number;
  mem_total: number;
  swap_used: number;
  swap_total: number;
  disk_used: number;
  disk_total: number;
  net_rx_speed: number;
  net_tx_speed: number;
  disk_read_speed: number;
  disk_write_speed: number;
  tcp_conns: number;
  udp_conns: number;
  processes: number;
}

export interface HistoryResponse {
  resources: ResourceHistoryPoint[];
  latency: Record<string, LatencySample[]>;
  uptime_segments: number[];
  uptime_pct: number;
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type LangMode = 'zh' | 'en';
export type ViewMode = 'cards' | 'table';
export type SortKey = 'default' | 'name' | 'cpu' | 'memory' | 'disk' | 'speed' | 'latency' | 'uptime';
export type TopStatMode = 'cpu' | 'memory' | 'net';
export type LatencyDisplayStyle = 'blocks' | 'values';

export interface SSOUser {
  id: number;
  username: string;
  email: string;
  display_name: string;
  role: 'admin' | 'user';
}

export interface NodeToken {
  token: string;
  node_id: string;
  owner_user_id: number;
  owner_username: string;
  label: string;
  created_at: number;
}

export interface DisplaySettings {
  theme: ThemeMode;
  lang: LangMode;
  showOverview: boolean;
  showMap: boolean;
  showGroups: boolean;
  showLatency: boolean;
  latencyStyle: LatencyDisplayStyle;
  topStat: TopStatMode;
  viewMode: ViewMode;
}
