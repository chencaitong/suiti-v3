import java.io.*;
import java.util.*;
import java.util.zip.*;

public class NormalizeApk {
    public static void main(String[] args) throws Exception {
        File src = new File(args[0]);
        File dst = new File(args[1]);
        try (ZipFile zip = new ZipFile(src);
             ZipOutputStream out = new ZipOutputStream(new FileOutputStream(dst))) {
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String posixName = entry.getName().replace('\\', '/');
                byte[] data;
                try (InputStream in = zip.getInputStream(entry)) {
                    data = in.readAllBytes();
                }
                boolean store = "resources.arsc".equals(posixName)
                        || posixName.endsWith(".jpg")
                        || posixName.endsWith(".jpeg")
                        || posixName.endsWith(".png")
                        || posixName.endsWith(".webp")
                        || posixName.endsWith(".gif");

                ZipEntry next = new ZipEntry(posixName);
                if (store) {
                    next.setMethod(ZipEntry.STORED);
                    next.setSize(data.length);
                    next.setCompressedSize(data.length);
                    CRC32 crc = new CRC32();
                    crc.update(data);
                    next.setCrc(crc.getValue());
                } else {
                    next.setMethod(ZipEntry.DEFLATED);
                }
                out.putNextEntry(next);
                out.write(data);
                out.closeEntry();
            }
        }
    }
}
