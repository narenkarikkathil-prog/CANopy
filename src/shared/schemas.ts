import { z } from 'zod';

export const transportKindSchema = z.enum(['ble', 'classic', 'usb', 'simulator']);

export const discoveredDeviceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  transport: transportKindSchema,
  rssi: z.number().optional(),
  address: z.string().optional(),
  portPath: z.string().optional(),
  baudRate: z.number().int().positive().optional(),
  vendorId: z.string().optional(),
  productId: z.string().optional(),
  friendlyDetail: z.string().optional(),
  isBluetoothClassic: z.boolean().optional(),
  bluetoothDirectionHint: z.enum(['outgoing', 'incoming', 'unknown']).optional(),
});

export const connectRequestSchema = z.object({
  device: discoveredDeviceSchema,
  profileProtocol: z.string().max(4).optional(),
  simulatorConfig: z
    .object({
      errorRate: z.number().min(0).max(1),
      timeoutRate: z.number().min(0).max(1),
      baseLatencyMs: z.number().min(0).max(5000),
      adapterProfile: z.enum(['stn2255', 'elm327']),
    })
    .optional(),
});

export const signalDefinitionSchema = z.object({
  id: z.string().min(1),
  vehicleName: z.string(),
  commandName: z.string(),
  header: z.string(),
  modePid: z.string().min(2),
  formula: z.string(),
  units: z.string(),
  minVal: z.number(),
  maxVal: z.number(),
  category: z.string().optional(),
  description: z.string().optional(),
  isCustom: z.boolean().optional(),
  obdbFmt: z
    .object({
      bix: z.number().optional(),
      len: z.number(),
      blsb: z.boolean().optional(),
      sign: z.boolean().optional(),
      add: z.number().optional(),
      mul: z.number().optional(),
      div: z.number().optional(),
      min: z.number().optional(),
      max: z.number().optional(),
      unit: z.string().optional(),
    })
    .optional(),
});

export const alertOperatorSchema = z.enum(['>', '<', '>=', '<=', '==']);

export const alertRuleSchema = z.object({
  id: z.string().min(1),
  signalId: z.string().min(1),
  signalName: z.string().min(1),
  operator: alertOperatorSchema,
  threshold: z.number(),
  soundEnabled: z.boolean(),
  enabled: z.boolean(),
});

export const loggerConfigSchema = z
  .object({
    outputDir: z.string().min(1),
    format: z.enum(['csv', 'json']),
    maxFileSizeMb: z.number().positive(),
    maxDurationMin: z.number().positive(),
    startTrigger: z
      .object({
        signalId: z.string(),
        operator: alertOperatorSchema,
        threshold: z.number(),
      })
      .nullable()
      .optional(),
    stopOnDisconnect: z.boolean(),
  })
  .partial();

export const streamConfigSchema = z.object({
  wsEnabled: z.boolean(),
  wsPort: z.number().int().min(1024).max(65535),
  udpEnabled: z.boolean(),
  udpHost: z.string().min(1),
  udpPort: z.number().int().min(1024).max(65535),
});

export const dbcDatabaseSchema = z.object({
  fileName: z.string().min(1),
  messages: z.array(
    z.object({
      id: z.number().int().nonnegative(),
      idHex: z.string(),
      name: z.string(),
      dlc: z.number().int().min(0).max(64),
      sender: z.string(),
      signals: z.array(
        z.object({
          name: z.string(),
          startBit: z.number(),
          length: z.number(),
          littleEndian: z.boolean(),
          signed: z.boolean(),
          scale: z.number(),
          offset: z.number(),
          min: z.number(),
          max: z.number(),
          unit: z.string(),
        })
      ),
    })
  ),
});
