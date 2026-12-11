import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { disposeObject3D } from "../../../src/client/scene/primitives";

describe("disposeObject3D", () => {
  it("disposes character meshes and sprite material/texture without disposing the shared sprite geometry", () => {
    const group = new THREE.Group();
    const meshGeo = new THREE.BoxGeometry(1, 1, 1);
    const meshMat = new THREE.MeshBasicMaterial();
    const mesh = new THREE.Mesh(meshGeo, meshMat);
    group.add(mesh);

    const texture = new THREE.Texture();
    const spriteMat = new THREE.SpriteMaterial({ map: texture });
    const sprite = new THREE.Sprite(spriteMat);
    const otherSprite = new THREE.Sprite(new THREE.SpriteMaterial());
    expect(sprite.geometry).toBe(otherSprite.geometry);
    group.add(sprite);

    const meshGeoDispose = vi.spyOn(meshGeo, "dispose");
    const meshMatDispose = vi.spyOn(meshMat, "dispose");
    const spriteGeoDispose = vi.spyOn(sprite.geometry, "dispose");
    const spriteMatDispose = vi.spyOn(spriteMat, "dispose");
    const textureDispose = vi.spyOn(texture, "dispose");

    disposeObject3D(group);

    expect(meshGeoDispose).toHaveBeenCalledTimes(1);
    expect(meshMatDispose).toHaveBeenCalledTimes(1);
    expect(spriteMatDispose).toHaveBeenCalledTimes(1);
    expect(textureDispose).toHaveBeenCalledTimes(1);
    expect(spriteGeoDispose).not.toHaveBeenCalled();

    // Scene teardown explicitly opts in to disposing the shared sprite geometry once.
    const sceneRoot = new THREE.Group();
    sceneRoot.add(otherSprite);
    const secondSprite = new THREE.Sprite(new THREE.SpriteMaterial());
    sceneRoot.add(secondSprite);

    disposeObject3D(sceneRoot, { disposeSharedSpriteGeometry: true });
    expect(spriteGeoDispose).toHaveBeenCalledTimes(1);
  });
});
