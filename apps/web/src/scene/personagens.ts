import { useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { CharacterId } from '@trukenza/shared';
import { finishCharacter } from './acabamento';
import { FaceRelief, Mouth, MOUTH_Y } from './mouth';
import { buildRig, type Build, type Rig } from './rig';

/**
 * Personagens modelados no Blender (`assets/blender/personagens.py`, `public/modelos/personagens.glb`): o corpo
 * numa malha só, vestida no esqueleto de `rig.ts`, e o rosto em peças com a origem no ponto de giro.
 */

export const PERSONAGENS_URL = '/modelos/personagens.glb?v=corpo-continuo-2';
const DRACO = '/draco/';

/** Uma peça do rosto e a posição de repouso dela em relação ao centro da cabeça. */
export interface FacePart {
  node: THREE.Object3D;
  rest: THREE.Vector3;
}

/** 0 = esquerda do personagem, 1 = direita. */
type Pair = [FacePart, FacePart];

export interface CharacterModel {
  build: Build;
  rig: Rig;
  iris: Pair;
  lidUp: Pair;
  lidLow: Pair;
  brow: Pair;
  nose: FacePart;
  moustache: FacePart | null;
  tail: THREE.Object3D | null;
  mouth: Mouth;
}

/** Relevo do rosto de cada personagem: calculado uma vez, serve a todos os bonecos iguais. */
const reliefs = new Map<CharacterId, FaceRelief>();

function reliefOf(character: CharacterId, head: THREE.Object3D, r: number): FaceRelief {
  let relief = reliefs.get(character);
  if (!relief) {
    const skins: { position: ArrayLike<number>; index: ArrayLike<number> }[] = [];
    head.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !['_pele', '_focinho'].some((s) => (mesh.material as THREE.Material).name === character + s)) return;
      // O focinho do porco fica acima da boca e não é onde ela assenta; o do gato, sim.
      if (character === 'presuntinho' && (mesh.material as THREE.Material).name.endsWith('_focinho')) return;
      skins.push({ position: mesh.geometry.getAttribute('position').array, index: mesh.geometry.index!.array });
    });
    const y = MOUTH_Y(character, r);
    relief = new FaceRelief(skins, r * 0.5, y - r * 0.36, y + r * 0.22);
    reliefs.set(character, relief);
  }
  return relief;
}

/** Um boneco completo deste personagem (geometria e materiais compartilhados; ossos e boca, próprios). */
export function useCharacterModel(character: CharacterId): CharacterModel {
  const gltf = useGLTF(PERSONAGENS_URL, DRACO);
  const model = useMemo((): CharacterModel => {
    const find = (part: string) => gltf.scene.getObjectByName(`${character}_${part}`) ?? null;
    const take = (part: string): THREE.Object3D => {
      const src = find(part);
      if (!src) throw new Error(`peça ausente no modelo: ${character}_${part}`);
      const copy = src.clone();
      // Os materiais são compartilhados pelos clones: o acabamento entra uma vez em cada.
      finishCharacter(copy);
      copy.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
      });
      return copy;
    };
    const body = take('corpo');
    const { ombro, quadril, cabeca } = body.userData as { ombro: number; quadril: number; cabeca: number };
    const build: Build = { sx: ombro, hx: quadril, r: cabeca };
    const rig = buildRig(body, build);
    const head = take('cabeca');
    rig.headCenter.add(head);
    const facePart = (part: string): FacePart => {
      const node = take(part);
      rig.headCenter.add(node);
      return { node, rest: node.position.clone() };
    };
    const pair = (part: string): Pair => [facePart(`${part}_esq`), facePart(`${part}_dir`)];
    pair('olho');
    const mouth = new Mouth(character, build.r, reliefOf(character, head, build.r));
    rig.headCenter.add(mouth.mesh);
    const tail = find('cauda') ? take('cauda') : null;
    if (tail) rig.hips.add(tail);
    return {
      build, rig, mouth, tail,
      iris: pair('iris'), lidUp: pair('palpebra'), lidLow: pair('palpebra_inf'), brow: pair('sobr'),
      nose: facePart('nariz'), moustache: find('bigode') ? facePart('bigode') : null,
    };
  }, [gltf, character]);
  useEffect(() => () => {
    model.rig.dispose();
    model.mouth.dispose();
  }, [model]);
  return model;
}

useGLTF.preload(PERSONAGENS_URL, DRACO);
