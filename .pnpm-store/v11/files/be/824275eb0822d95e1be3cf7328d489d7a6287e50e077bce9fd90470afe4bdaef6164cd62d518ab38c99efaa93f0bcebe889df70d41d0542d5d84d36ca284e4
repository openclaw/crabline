import { t as esmExternalRequirePlugin } from "./shared/constructors-rJM_SZeu.mjs";
import { R as BuiltinPlugin, qt as StringOrRegExp } from "./shared/define-config-vckEQg8d.mjs";
import { _ as BindingReplacePluginConfig } from "./shared/binding-DSzuaoZQ.mjs";
interface InjectPluginOptions {
  /**
   * Only inject into modules whose id matches these patterns.
   */
  include?: StringOrRegExp | StringOrRegExp[];
  /**
   * Never inject into modules whose id matches these patterns, even if they match {@linkcode include}.
   */
  exclude?: StringOrRegExp | StringOrRegExp[];
}
/**
 * Injects imports for global variables a module uses, like `@rollup/plugin-inject`.
 *
 * `values` takes the same shape as the `transform.inject` option.
 *
 * @example
 * **Skip dependencies**
 * ```js
 * injectPlugin(
 *   { useState: ['#app', 'useState'] },
 *   { exclude: /node_modules/ },
 * )
 * ```
 *
 * @see https://rolldown.rs/builtin-plugins/inject
 * @category Builtin Plugins
 */
export declare function injectPlugin(values: Record<string, string | [string, string]>, options?: InjectPluginOptions): BuiltinPlugin;
/**
 * Replaces targeted strings in files while bundling.
 *
 * @example
 * **Basic usage**
 * ```js
 * replacePlugin({
 *   'process.env.NODE_ENV': JSON.stringify('production'),
 *    __buildVersion: 15
 * })
 * ```
 * @example
 * **With options**
 * ```js
 * replacePlugin({
 *   'process.env.NODE_ENV': JSON.stringify('production'),
 *   __buildVersion: 15
 * }, {
 *   preventAssignment: false,
 * })
 * ```
 *
 * @see https://rolldown.rs/builtin-plugins/replace
 * @category Builtin Plugins
 */
export declare function replacePlugin(values?: BindingReplacePluginConfig["values"], options?: Omit<BindingReplacePluginConfig, "values">): BuiltinPlugin;
export { type InjectPluginOptions, esmExternalRequirePlugin };