{
  description = "Health metrics: chart images for e-ink frames (Firebase Functions + admin site)";

  inputs = {
    # Same pin as photopainter: firebase-tools builds here on darwin
    nixpkgs.url = "github:NixOS/nixpkgs/9fbb54b33e91ee4ca368e35a78e0613c720600b3";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let pkgs = nixpkgs.legacyPackages.${system};
      in {
        devShells.default = pkgs.mkShell {
          buildInputs = [ pkgs.nodejs_24 pkgs.firebase-tools pkgs.jdk21 pkgs.git pkgs.gh ];
          shellHook = ''
            export JAVA_HOME="${pkgs.jdk21.home}"
            # Fonts bundled into the function for chart text (DejaVu, permissive licence)
            export DEJAVU="${pkgs.dejavu_fonts}/share/fonts/truetype"
          '';
        };

        # Glyph generation (FreeType hinted mono via Pillow): nix develop .#tools
        devShells.tools = pkgs.mkShell {
          buildInputs = [ (pkgs.python3.withPackages (p: [ p.pillow ])) ];
        };
      });
}
