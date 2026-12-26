import { uploadedName } from "../name"

describe("uploadedName", () => {
  it.each([
    ["photo.png", "photo.png"],
    ["Ēdienkarte – 夏.jpg", "Ēdienkarte – 夏.jpg"],
    ["../../etc/photo.png", "photo.png"],
    ["C:\\Users\\anna\\photo.png", "photo.png"],
    ["photo.exe", "photo.exe"],
    ["  two\r\nlines\0.png ", "two lines .png"],
    ["half \ud83d.png", "half  .png"],
    ["cafe\u0301.png", "caf\u00e9.png"],
  ])("takes %j as %j", (sent, name) => {
    expect(uploadedName(sent, "image/png")).toBe(name)
  })

  it.each(["", "  ", "folder/", "\0"])("gives %j a name", (sent) => {
    expect(uploadedName(sent, "image/jpeg")).toBe("image.jpg")
    expect(uploadedName(sent, "image/svg+xml")).toBe("image.svg")
  })

  it("cuts a long name between two characters", () => {
    expect(uploadedName("😀".repeat(300), "image/png")).toBe("😀".repeat(255))
  })
})
