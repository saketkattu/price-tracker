import type { StoreStrategy, StoreType } from './types'
import { AmazonInStrategy } from './amazon-in'
import { FlipkartStrategy } from './flipkart'
import { ZaraStrategy } from './zara'
import { HMStrategy } from './hm'
import { UniqloStrategy } from './uniqlo'
import { ShopifyStrategy } from './shopify'
import { GenericStrategy } from './generic'

const strategies: Record<StoreType, StoreStrategy> = {
  amazon_in: new AmazonInStrategy(),
  flipkart: new FlipkartStrategy(),
  zara: new ZaraStrategy(),
  hm: new HMStrategy(),
  uniqlo: new UniqloStrategy(),
  shopify: new ShopifyStrategy(),
  generic: new GenericStrategy(),
}

export function getStrategy(store: StoreType): StoreStrategy {
  return strategies[store] || strategies.generic
}

export { detectStore } from './detect'
export type { StoreType, ScrapedProduct, StoreStrategy } from './types'
