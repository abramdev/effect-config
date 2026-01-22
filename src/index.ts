export { ConfigTag, ConfigLive, ConfigLayer, makeConfigService } from './service'
export {
  ConfigComposerTag,
  ConfigComposerLive,
  ConfigComposerLayer,
  makeConfigComposerService,
} from './composer'

export {
  FileSystemStorageLive,
  MemoryStorageLive,
  makeBrowserStorage,
  LocalStorageLive,
  SessionStorageLive,
} from './storage'
export { jsonParse, jsonSerialize, parseJsonString, parseJsonObject } from './json-utils'
export { validateConfigForSave, decodeConfigAfterLoad } from './validation'
export {
  detectEncryptionMode,
  addVersionToData,
  createFullEncryptionContainer,
  createFieldEncryptionContainer,
  type EncryptionMode,
} from './crypto'
export { configMigrationPipeline } from './migration'
export {
  getConfigPath,
  loadConfigFromFile,
  saveConfigToFile,
  writeFileAtomic,
  writeFileAtomicWithDedup,
  type WriteFileAtomicOptions,
  isFlatValue,
} from './file'
export { deriveKey, deriveKeyFromRedacted, encrypt, decrypt } from './crypto'
export {
  SENSITIVE_FIELD,
  getSensitiveFieldPaths,
  encryptFields,
  decryptFields,
  type EncryptedField,
  type EncryptedDataContainer,
} from './sensitive'
export {
  runMigrations,
  runMigrationsTyped,
  validateMigrationChain,
  validateVersion,
  DEFAULT_VERSION_FIELD,
} from './migration'
export type { VersionMigration, MigrationMap } from './migration'
export {
  validateFlatStructure,
  validateType,
  validateTypes,
  validateRequiredFields,
} from './validation'
export {
  addVersionField,
  createVersionConstraintSchema,
  mergeVersionField,
  extractBaseSchema,
  createVersionSchemas,
} from './schema'
export type {
  Config,
  ConfigService,
  ConfigOptions,
  ConfigComposerChangeEvent,
  ConfigComposerInspectResult,
  ConfigLayerEntry,
  ConfigLayerPolicy,
  ConfigComposerOptions,
  ConfigComposerService,
  ConfigComposerWriteOptions,
  FlatConfigValue,
  OnDidChangeCallback,
  OnDidAnyChangeCallback,
  OnDidComposerChangeCallback,
  Unsubscribe,
  Storage,
} from './types'
export { StorageTag } from './types'

// ============================================================================
// Error type exports (all error types)
// ============================================================================

export type {
  ConfigError,
  FileError,
  ValidationError,
  ComposerError,
  SerializationError,
  EncryptionError,
  MigrationError,
} from './errors'

export {
  FileNotFoundError,
  PermissionDeniedError,
  FileReadError,
  FileWriteError,
  FileWatchError,
  TypeValidationError,
  RequiredFieldError,
  ConfigValidationErrors,
  ConfigValidationError,
  LayerWriteDeniedError,
  JsonParseError,
  JsonSerializeError,
  DeserializeError,
  SerializeError,
  EncryptionKeyError,
  EncryptionFormatError,
  EncryptionOperationError,
  MigrationParseError,
  MigrationStepError,
} from './errors'
