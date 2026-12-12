export async function saveResult(count: number, mode: "tap" | "cam") {
  const image = new Image();
  image.src = "/ring.webp";
  await Promise.all([image.decode(), document.fonts.load("100px Anton")]);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 675;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(image, 0, 0, 1200, 675);
  const fade = ctx.createLinearGradient(0, 0, 760, 0);
  fade.addColorStop(0, "#090909");
  fade.addColorStop(1, "transparent");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 760, 675);
  ctx.translate(62, 0);
  ctx.transform(1, 0, -0.13, 1, 56, 0);
  ctx.fillStyle = "#ff3927";
  ctx.font = "44px Anton";
  ctx.fillText("CAM BOXING", 0, 103);
  ctx.fillStyle = "white";
  ctx.font = "32px Anton";
  ctx.fillText(
    "15 SEC RUSH    /    " + (mode === "cam" ? "CAMERA" : "TAP"),
    0,
    225,
  );
  ctx.font = "162px Anton";
  ctx.fillText(String(count) + " HITS", 0, 420, 590);
  ctx.fillStyle = "#ff3927";
  ctx.fillRect(0, 457, 230, 10);
  ctx.fillStyle = "#fff";
  ctx.font = "30px Anton";
  ctx.fillText("#CamBoxing", 0, 595);
  const link = document.createElement("a");
  link.download = "cam-boxing-" + mode + "-" + count + ".png";
  link.href = canvas.toDataURL();
  link.click();
}
