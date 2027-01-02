export interface Quality {
  id: number;
  name: string;
}

export interface AttachedParticle {
  system: string;
  id: number;
  attach_to_rootbone: boolean;
  name: string;
  attachment?: string;
}

export interface PaintKit {
  id: number;
  name: string;
}

export interface Spell {
  defindexes: number[];
  name: string;
  attribute: number;
  value: number;
}

export interface StrangePart {
  id: number;
  defindex: number;
  type: string;
}

export interface Paint {
  defindex: number;
  primaryColor: string;
  secondaryColor: string | null;
}

export interface SchemaAttribute {
  name: string;
  defindex: number;
  attribute_class?: string;
  description_string?: string;
  description_format?: string;
  effect_type: string;
  hidden: boolean;
  stored_as_integer: boolean;
}
