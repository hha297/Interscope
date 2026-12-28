import * as THREE from 'three';
import type { LiveryConfig, TransportMode, VehicleModelType } from '@interscope/shared-types';

export const DEFAULT_LIVERIES: Record<string, LiveryConfig> = {
  helsinki_hsl_bus: {
    id: 'helsinki_hsl_bus',
    operator: 'HSL',
    country: 'FI',
    city: 'Helsinki',
    mode: 'bus',
    primary: '#007AC9',
    accent: '#FFFFFF',
    glass: '#1B2A38',
    license: 'CC BY 4.0',
  },
  helsinki_hsl_trunk: {
    id: 'helsinki_hsl_trunk',
    operator: 'HSL',
    country: 'FI',
    city: 'Helsinki',
    mode: 'bus',
    primary: '#FF6319',
    accent: '#FFFFFF',
    glass: '#1B2A38',
    license: 'CC BY 4.0',
  },
  helsinki_hsl_tram: {
    id: 'helsinki_hsl_tram',
    operator: 'HSL',
    country: 'FI',
    city: 'Helsinki',
    mode: 'tram',
    primary: '#008151',
    accent: '#FFFFFF',
    glass: '#162A24',
    license: 'CC BY 4.0',
  },
  helsinki_hsl_metro: {
    id: 'helsinki_hsl_metro',
    operator: 'HSL',
    country: 'FI',
    city: 'Helsinki',
    mode: 'metro',
    primary: '#CA4000',
    accent: '#FFFFFF',
    glass: '#1A1E24',
    license: 'CC BY 4.0',
  },
  helsinki_hsl_ferry: {
    id: 'helsinki_hsl_ferry',
    operator: 'HSL',
    country: 'FI',
    city: 'Helsinki',
    mode: 'ferry',
    primary: '#007A99',
    accent: '#F0F4F8',
    glass: '#1A2B36',
    license: 'CC BY 4.0',
  },
  helsinki_hsl_train: {
    id: 'helsinki_hsl_train',
    operator: 'HSL',
    country: 'FI',
    city: 'Helsinki',
    mode: 'train',
    primary: '#8C4799',
    accent: '#FFFFFF',
    glass: '#1D1624',
    license: 'CC BY 4.0',
  },
  finland_vr_train: {
    id: 'finland_vr_train',
    operator: 'VR',
    country: 'FI',
    city: 'Helsinki',
    mode: 'train',
    primary: '#00873E',
    accent: '#FFFFFF',
    glass: '#172620',
    license: 'CC BY 4.0',
  },
  generic_bus: {
    id: 'generic_bus',
    operator: 'Transit',
    country: 'XX',
    city: 'Default',
    mode: 'bus',
    primary: '#007AC9',
    accent: '#FFFFFF',
    glass: '#1B2A38',
    license: 'MIT',
  },
  generic_tram: {
    id: 'generic_tram',
    operator: 'Transit',
    country: 'XX',
    city: 'Default',
    mode: 'tram',
    primary: '#008151',
    accent: '#FFFFFF',
    glass: '#162A24',
    license: 'MIT',
  },
  generic_metro: {
    id: 'generic_metro',
    operator: 'Transit',
    country: 'XX',
    city: 'Default',
    mode: 'metro',
    primary: '#CA4000',
    accent: '#FFFFFF',
    glass: '#1A1E24',
    license: 'MIT',
  },
  generic_train: {
    id: 'generic_train',
    operator: 'Transit',
    country: 'XX',
    city: 'Default',
    mode: 'train',
    primary: '#00873E',
    accent: '#FFFFFF',
    glass: '#172620',
    license: 'MIT',
  },
  generic_ferry: {
    id: 'generic_ferry',
    operator: 'Transit',
    country: 'XX',
    city: 'Default',
    mode: 'ferry',
    primary: '#007A99',
    accent: '#F0F4F8',
    glass: '#1A2B36',
    license: 'MIT',
  },
  generic_default: {
    id: 'generic_default',
    operator: 'Generic',
    country: 'XX',
    city: 'Default',
    mode: 'bus',
    primary: '#4A5568',
    accent: '#EDF2F7',
    glass: '#1A202C',
    license: 'MIT',
  },
};

export function resolveLivery(liveryId: string, mode?: TransportMode): LiveryConfig {
  const exact = DEFAULT_LIVERIES[liveryId];
  if (exact) return exact;
  if (mode) {
    const byMode = Object.values(DEFAULT_LIVERIES).find((l) => l.mode === mode);
    if (byMode) return byMode;
  }
  return DEFAULT_LIVERIES.generic_default!;
}

/**
 * Physical dimensions (meters) for low-poly vehicle models.
 * Pivot is bottom-center touching the ground plane (y = 0), nose pointing +Z.
 */
export const MODEL_DIMENSIONS: Record<
  VehicleModelType,
  { length: number; width: number; height: number }
> = {
  bus_standard: { length: 12, width: 2.55, height: 3.1 },
  bus_articulated: { length: 18, width: 2.55, height: 3.1 },
  bus_double_decker: { length: 11, width: 2.55, height: 4.3 },
  tram_module: { length: 24, width: 2.4, height: 3.4 },
  metro_car: { length: 22, width: 3.2, height: 3.7 },
  train_car: { length: 26, width: 3.1, height: 4.1 },
  ferry: { length: 30, width: 9.0, height: 6.5 },
};

/**
 * Create an RGB-mask shader material that tints a base GLB texture dynamically
 * without duplicating geometry files per operator.
 */
export function createRgbMaskLiveryMaterial(
  livery: LiveryConfig,
  maskTexture?: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMask: { value: maskTexture ?? null },
      uHasMask: { value: maskTexture ? 1.0 : 0.0 },
      uPrimaryColor: { value: new THREE.Color(livery.primary) },
      uAccentColor: { value: new THREE.Color(livery.accent) },
      uGlassColor: { value: new THREE.Color(livery.glass) },
      uOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMask;
      uniform float uHasMask;
      uniform vec3 uPrimaryColor;
      uniform vec3 uAccentColor;
      uniform vec3 uGlassColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      void main() {
        vec3 base = uPrimaryColor;
        if (uHasMask > 0.5) {
          vec3 m = texture2D(uMask, vUv).rgb;
          base = uPrimaryColor * m.r + uAccentColor * m.g + uGlassColor * m.b;
        }
        vec3 lightDir = normalize(vec3(0.4, 0.85, 0.5));
        float diffuse = max(dot(normalize(vNormal), lightDir), 0.35);
        gl_FragColor = vec4(base * diffuse, uOpacity);
      }
    `,
    transparent: true,
  });
}
