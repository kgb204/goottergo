`three.bundle.min.js` is Three.js r188 (MIT, see `three.LICENSE.txt`) plus the few
add-ons this game uses, bundled so the page works under its strict
`script-src 'self'` policy. To rebuild it:

    npm i three@0.188 esbuild
    cat > vendor.js <<'JS'
    export * from 'three';
    export { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
    export { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
    JS
    npx esbuild vendor.js --bundle --format=esm --minify --legal-comments=inline --outfile=three.bundle.min.js

When changing any game file, bump every `?v=N` together so browsers never mix
versions: `sed -i 's/?v=1/?v=2/g' index.html js/*.js`.
