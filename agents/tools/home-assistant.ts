/**
 * Home Assistant Tool
 * 
 * Smart home control via Home Assistant — lights, switches, climate, sensors, automations.
 * Requires HOME_ASSISTANT_URL and HOME_ASSISTANT_TOKEN to be configured.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';

export default defineTool({
  name: 'home-assistant',
  description: `Smart home control via Home Assistant — control lights, switches, climate, sensors, scenes, and automations. Requires Home Assistant to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "states", "state", "turnOn", "turnOff", "toggle", "setLight", "setClimate", "scenes", "activateScene", "automations", "triggerAutomation", "services", "callService"',
      required: true,
    },
    entityId: {
      type: 'string',
      description: 'Entity ID (e.g., "light.living_room", "switch.bedroom_fan", "climate.thermostat")',
      required: false,
    },
    domain: {
      type: 'string',
      description: 'Filter by domain: "light", "switch", "sensor", "climate", "cover", "media_player", "automation", "scene"',
      required: false,
    },
    brightness: {
      type: 'number',
      description: 'Brightness level (0-255) for lights',
      required: false,
    },
    colorTemp: {
      type: 'number',
      description: 'Color temperature in Kelvin (2700-6500) for lights',
      required: false,
    },
    rgbColor: {
      type: 'string',
      description: 'RGB color as comma-separated values (e.g., "255,0,0" for red)',
      required: false,
    },
    temperature: {
      type: 'number',
      description: 'Target temperature for climate devices',
      required: false,
    },
    hvacMode: {
      type: 'string',
      description: 'HVAC mode: "heat", "cool", "heat_cool", "auto", "dry", "fan_only", "off"',
      required: false,
    },
    fanMode: {
      type: 'string',
      description: 'Fan mode: "auto", "low", "medium", "high"',
      required: false,
    },
    service: {
      type: 'string',
      description: 'Service to call (for advanced use)',
      required: false,
    },
    serviceData: {
      type: 'string',
      description: 'JSON string of service data (for advanced use)',
      required: false,
    },
  },
  execute: async ({ action, entityId, domain, brightness, colorTemp, rgbColor, temperature, hvacMode, fanMode, service, serviceData }, ctx) => {
    ctx.log(`🏠 Home Assistant: ${action} ${entityId || domain || ''}`);

    // Permission check
    const permission = await checkPermission('home', String(action), ctx);
    if (!permission.allowed) return permission;

    const baseUrl = process.env.HOME_ASSISTANT_URL;
    const token = process.env.HOME_ASSISTANT_TOKEN;

    if (!baseUrl || !token) {
      return {
        error: 'Home Assistant not configured. Add HOME_ASSISTANT_URL and HOME_ASSISTANT_TOKEN to .env.local',
        action_needed: 'configure_home_assistant',
      };
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // Helper to call Home Assistant API
    const haApi = async (method: string, path: string, body?: any) => {
      const url = `${baseUrl}/api/${path}`;
      const res = await fetch(url, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const error = await res.text().catch(() => '');
        return { error: `Home Assistant error: ${res.status} ${error}` };
      }
      if (res.status === 204) return { success: true };
      return await res.json();
    };

    // Parse state into friendly format
    const parseState = (entity: any) => ({
      entityId: entity.entity_id,
      state: entity.state,
      friendlyName: entity.attributes?.friendly_name,
      domain: entity.entity_id?.split('.')[0],
      // Include relevant attributes based on domain
      ...(entity.attributes?.brightness !== undefined && { brightness: Math.round(entity.attributes.brightness / 255 * 100) + '%' }),
      ...(entity.attributes?.color_temp !== undefined && { colorTemp: entity.attributes.color_temp }),
      ...(entity.attributes?.rgb_color !== undefined && { rgbColor: entity.attributes.rgb_color }),
      ...(entity.attributes?.temperature !== undefined && { temperature: entity.attributes.temperature }),
      ...(entity.attributes?.current_temperature !== undefined && { currentTemp: entity.attributes.current_temperature }),
      ...(entity.attributes?.hvac_action !== undefined && { hvacAction: entity.attributes.hvac_action }),
      ...(entity.attributes?.unit_of_measurement !== undefined && { unit: entity.attributes.unit_of_measurement }),
      ...(entity.attributes?.device_class !== undefined && { deviceClass: entity.attributes.device_class }),
      lastChanged: entity.last_changed,
    });

    switch (action) {
      case 'states': {
        const result = await haApi('GET', 'states');
        if ('error' in result) return result;

        let entities = result as any[];
        if (domain) {
          entities = entities.filter((e: any) => e.entity_id?.startsWith(`${domain}.`));
        }

        // Group by domain for readability
        const grouped: Record<string, any[]> = {};
        entities.forEach((e: any) => {
          const d = e.entity_id?.split('.')[0] || 'unknown';
          if (!grouped[d]) grouped[d] = [];
          grouped[d].push(parseState(e));
        });

        return {
          entities: domain ? entities.map(parseState) : grouped,
          count: entities.length,
          domains: Object.keys(grouped),
        };
      }

      case 'state': {
        if (!entityId) return { error: 'entityId is required for state action' };

        const result = await haApi('GET', `states/${entityId}`);
        if ('error' in result) return result;

        return parseState(result);
      }

      case 'turnOn': {
        if (!entityId) return { error: 'entityId is required for turnOn action' };

        const entityDomain = (entityId as string).split('.')[0];
        const result = await haApi('POST', `services/${entityDomain}/turn_on`, {
          entity_id: entityId,
        });

        if ('error' in result) return result;
        ctx.log(`✅ Turned on: ${entityId}`);
        return { success: true, entityId, action: 'turned_on', message: `✅ Turned on ${entityId}` };
      }

      case 'turnOff': {
        if (!entityId) return { error: 'entityId is required for turnOff action' };

        const entityDomain = (entityId as string).split('.')[0];
        const result = await haApi('POST', `services/${entityDomain}/turn_off`, {
          entity_id: entityId,
        });

        if ('error' in result) return result;
        ctx.log(`✅ Turned off: ${entityId}`);
        return { success: true, entityId, action: 'turned_off', message: `✅ Turned off ${entityId}` };
      }

      case 'toggle': {
        if (!entityId) return { error: 'entityId is required for toggle action' };

        const entityDomain = (entityId as string).split('.')[0];
        const result = await haApi('POST', `services/${entityDomain}/toggle`, {
          entity_id: entityId,
        });

        if ('error' in result) return result;
        ctx.log(`✅ Toggled: ${entityId}`);
        return { success: true, entityId, action: 'toggled', message: `✅ Toggled ${entityId}` };
      }

      case 'setLight': {
        if (!entityId) return { error: 'entityId is required for setLight action' };
        if (!entityId.toString().startsWith('light.')) {
          return { error: 'setLight only works with light entities (light.*)' };
        }

        const data: any = { entity_id: entityId };
        if (brightness !== undefined) data.brightness = Math.round((brightness as number) * 255 / 100);
        if (colorTemp !== undefined) {
          // Convert Kelvin to mireds (Home Assistant uses mireds internally)
          data.color_temp_kelvin = colorTemp;
        }
        if (rgbColor) {
          const rgb = (rgbColor as string).split(',').map(n => parseInt(n.trim()));
          if (rgb.length === 3) data.rgb_color = rgb;
        }

        const result = await haApi('POST', 'services/light/turn_on', data);
        if ('error' in result) return result;

        ctx.log(`💡 Set light: ${entityId}`);
        return {
          success: true,
          entityId,
          settings: {
            brightness: brightness !== undefined ? `${brightness}%` : undefined,
            colorTemp: colorTemp !== undefined ? `${colorTemp}K` : undefined,
            rgbColor: rgbColor || undefined,
          },
          message: `💡 Light adjusted: ${entityId}`,
        };
      }

      case 'setClimate': {
        if (!entityId) return { error: 'entityId is required for setClimate action' };
        if (!entityId.toString().startsWith('climate.')) {
          return { error: 'setClimate only works with climate entities (climate.*)' };
        }

        const results: string[] = [];

        // Set HVAC mode if specified
        if (hvacMode) {
          const modeResult = await haApi('POST', 'services/climate/set_hvac_mode', {
            entity_id: entityId,
            hvac_mode: hvacMode,
          });
          if ('error' in modeResult) return modeResult;
          results.push(`Mode: ${hvacMode}`);
        }

        // Set temperature if specified
        if (temperature !== undefined) {
          const tempResult = await haApi('POST', 'services/climate/set_temperature', {
            entity_id: entityId,
            temperature,
          });
          if ('error' in tempResult) return tempResult;
          results.push(`Temperature: ${temperature}°`);
        }

        // Set fan mode if specified
        if (fanMode) {
          const fanResult = await haApi('POST', 'services/climate/set_fan_mode', {
            entity_id: entityId,
            fan_mode: fanMode,
          });
          if ('error' in fanResult) return fanResult;
          results.push(`Fan: ${fanMode}`);
        }

        if (results.length === 0) {
          return { error: 'Provide at least one setting: temperature, hvacMode, or fanMode' };
        }

        ctx.log(`🌡️ Set climate: ${entityId}`);
        return {
          success: true,
          entityId,
          changes: results,
          message: `🌡️ Climate adjusted: ${results.join(', ')}`,
        };
      }

      case 'scenes': {
        const result = await haApi('GET', 'states');
        if ('error' in result) return result;

        const scenes = (result as any[])
          .filter((e: any) => e.entity_id?.startsWith('scene.'))
          .map((e: any) => ({
            entityId: e.entity_id,
            name: e.attributes?.friendly_name,
          }));

        return {
          scenes,
          count: scenes.length,
        };
      }

      case 'activateScene': {
        if (!entityId) return { error: 'entityId is required for activateScene action' };

        const result = await haApi('POST', 'services/scene/turn_on', {
          entity_id: entityId,
        });

        if ('error' in result) return result;
        ctx.log(`🎬 Activated scene: ${entityId}`);
        return { success: true, entityId, message: `🎬 Scene activated: ${entityId}` };
      }

      case 'automations': {
        const result = await haApi('GET', 'states');
        if ('error' in result) return result;

        const automations = (result as any[])
          .filter((e: any) => e.entity_id?.startsWith('automation.'))
          .map((e: any) => ({
            entityId: e.entity_id,
            name: e.attributes?.friendly_name,
            state: e.state,
            lastTriggered: e.attributes?.last_triggered,
          }));

        return {
          automations,
          count: automations.length,
        };
      }

      case 'triggerAutomation': {
        if (!entityId) return { error: 'entityId is required for triggerAutomation action' };

        const result = await haApi('POST', 'services/automation/trigger', {
          entity_id: entityId,
        });

        if ('error' in result) return result;
        ctx.log(`⚡ Triggered automation: ${entityId}`);
        return { success: true, entityId, message: `⚡ Automation triggered: ${entityId}` };
      }

      case 'services': {
        const result = await haApi('GET', 'services');
        if ('error' in result) return result;

        const services = (result as any[]).map((s: any) => ({
          domain: s.domain,
          services: Object.keys(s.services || {}),
        }));

        return {
          services,
          count: services.length,
          note: 'Use callService with domain.service_name to call specific services',
        };
      }

      case 'callService': {
        if (!service) return { error: 'service is required for callService action (format: domain.service_name)' };

        const [serviceDomain, serviceName] = (service as string).split('.');
        if (!serviceDomain || !serviceName) {
          return { error: 'service must be in format "domain.service_name" (e.g., "light.turn_on")' };
        }

        let data: any = {};
        if (serviceData) {
          try {
            data = JSON.parse(serviceData as string);
          } catch {
            return { error: 'serviceData must be valid JSON' };
          }
        }
        if (entityId) data.entity_id = entityId;

        const result = await haApi('POST', `services/${serviceDomain}/${serviceName}`, data);
        if ('error' in result) return result;

        ctx.log(`✅ Called service: ${service}`);
        return { success: true, service, data, message: `✅ Service called: ${service}` };
      }

      default:
        return { error: `Unknown action: "${action}". Available: states, state, turnOn, turnOff, toggle, setLight, setClimate, scenes, activateScene, automations, triggerAutomation, services, callService` };
    }
  },
});
