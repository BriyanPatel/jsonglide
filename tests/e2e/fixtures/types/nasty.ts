export interface Nasty {
  people: Person[];
  "by day": Record<string, ByDay | null>;
  tree: Tree;
  chain: Chain;
  orders: Order[];
  carts: Cart[];
  string: NastyString;
  option: Option;
  date: NastyDate;
  Record: NastyRecord;
  empty: Record<string, unknown>;
  pairs: number[][];
  what: What;
  "odd keys": OddKeys;
}

export interface Person {
  /** JavaScript can change numbers such as -9223372036854775808. */
  id: number;
  userName: string;
  URLPath: string;
  home_address: Address | null;
  work_address: Address;
  /** A date, such as 2001-02-28. */
  born: string;
  type: string;
  score: number;
  /** JavaScript can change numbers such as 12345678901234567890. */
  wide: number;
  /** JavaScript can change numbers such as 123456789012345678901234567890. */
  huge: number;
  tags: (string | null)[];
  mix: string | number;
  /** Always null here. */
  nothing: null;
  class: string;
  self: boolean;
  Self: number;
  nick?: string;
  /** JavaScript can change numbers such as 1e400. */
  far?: number;
  /** JavaScript can change numbers such as 0.12345678901234567890. */
  long?: number;
}

export interface ByDay {
  sold: number;
  back?: (number | null)[];
}

export interface Tree {
  name: string;
  children: Tree[];
}

export interface Chain {
  value: number;
  next: Chain | null;
}

export interface Order {
  total: number;
  items: Item[];
  /** A date with time, such as 2024-01-01T10:00:00Z. */
  at: string;
}

export interface Cart {
  items: CartItem[];
}

export interface NastyString {
  Vec: number;
}

export interface Option {
  Some: number;
}

export interface NastyDate {
  list: number[];
}

export interface NastyRecord {
  a: A;
}

export interface What {
  in: (string | number | boolean | number[] | In | null)[];
}

export interface OddKeys {
  "": number;
  "a,b": number;
  "a\"b": number;
  "a\\b": number;
  "a`b": number;
  "-": number;
  "1st": number;
  "😀": number;
  $ref: number;
  "a.b": number;
  "a-b": number;
  a_b: number;
  aB: number;
  "\u202e*/": number;
  línea: number;
  名前: number;
  "नाम": number;
  İx: number;
  ﬁ: number;
  "line\u000abreak": number;
  "</script>": number;
  __proto__: number;
  constructor: number;
  "${x}": number;
  "\u2028": number;
  "é": number;
  é: number;
  ID: number;
  id: number;
  Id: number;
  _: number;
  "#[x]": number;
  toString: number;
  hashCode: number;
  component1: number;
  copy: number;
  type: string;
  object: string;
  val: string;
  func: string;
  enum: string;
  async: string;
  gen: string;
  crate: string;
  super: string;
  fun: string;
  typeof: string;
  /** A date with time, such as 2024-01-01 10:00:00. */
  when: string;
}

export interface Address {
  street: string;
  zip: number;
}

export interface Item {
  sku: string;
  options: ItemOption[][];
}

export interface CartItem {
  sku: string;
  count: number;
}

export interface A {
  list: string;
}

export interface In {
  q: number;
}

export interface ItemOption {
  size: string;
}
