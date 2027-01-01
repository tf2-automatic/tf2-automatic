export interface SchemaItem {
  name: string;
  defindex: number;
  item_class: string;
  item_type_name: string;
  item_name: string;
  proper_name: boolean;
  item_slot?: string;
  model_player?: string | null;
  item_quality: number;
  image_inventory?: string;
  min_ilevel: number;
  max_ilevel: number;
  image_url?: string;
  image_url_large?: string;
  craft_class?: string;
  craft_material_type?: string;
  capabilities: Capabilities;
  used_by_classes?: string[];
  item_description?: string;
  styles?: Style[];
  attributes?: Attribute[];
  drop_type?: string;
  item_set?: string;
  holiday_restriction?: string;
  per_class_loadout_slots?: PerClassLoadoutSlots;
  tool?: Tool;
}

export interface Capabilities {
  nameable?: boolean;
  can_gift_wrap: boolean;
  can_craft_mark?: boolean;
  can_be_restored?: boolean;
  strange_parts: boolean;
  can_card_upgrade?: boolean;
  can_strangify: boolean;
  can_killstreakify: boolean;
  can_consume: boolean;
  can_collect?: boolean;
  paintable?: boolean;
  can_craft_if_purchased?: boolean;
  can_craft_count?: boolean;
  can_unusualify?: boolean;
  usable_gc?: boolean;
  usable?: boolean;
  can_customize_texture?: boolean;
  usable_out_of_game?: boolean;
  can_spell_page?: boolean;
  duck_upgradable?: boolean;
  decodable?: boolean;
}

export interface Style {
  name: string;
  additional_hidden_bodygroups?: AdditionalHiddenBodygroups;
}

export interface AdditionalHiddenBodygroups {
  dogtags?: number;
  headphones?: number;
  head?: number;
  hat?: number;
  grenades?: number;
}

export interface Attribute {
  name: string;
  class: string;
  value: number;
}

export interface PerClassLoadoutSlots {
  Soldier: string;
  Heavy?: string;
  Pyro?: string;
  Engineer?: string;
  Demoman?: string;
}

export interface Tool {
  type: string;
  use_string?: string;
  usage_capabilities?: UsageCapabilities;
  restriction?: string;
}

export interface UsageCapabilities {
  can_consume?: boolean;
  can_killstreakify?: boolean;
  can_unusualify?: boolean;
  can_spell_page?: boolean;
  can_card_upgrade?: boolean;
  strange_parts?: boolean;
  can_strangify?: boolean;
  decodable?: boolean;
  duck_upgradable?: boolean;
  can_gift_wrap?: boolean;
  paintable?: boolean;
  paintable_team_colors?: boolean;
  nameable?: boolean;
  can_customize_texture?: boolean;
}
