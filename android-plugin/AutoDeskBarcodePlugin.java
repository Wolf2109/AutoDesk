package rs.autodijagnostikalazarevic.autodesk;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.multi.GenericMultipleBarcodeReader;
import java.util.*;

@CapacitorPlugin(name="AutoDeskBarcode")
public class AutoDeskBarcodePlugin extends Plugin {
    @PluginMethod public void decode(PluginCall call) {
        java.util.concurrent.ForkJoinPool.commonPool().execute(() -> {
            Bitmap bitmap=null;
            try {
                String data=call.getString("image", "");
                byte[] bytes=Base64.decode(data.substring(data.indexOf(',')+1), Base64.DEFAULT);
                bitmap=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                if(bitmap==null) throw new IllegalArgumentException("Invalid image");
                int w=bitmap.getWidth(), h=bitmap.getHeight();
                int[] pixels=new int[w*h]; bitmap.getPixels(pixels,0,w,0,0,w,h);
                RGBLuminanceSource source=new RGBLuminanceSource(w,h,pixels);
                Map<DecodeHintType,Object> hints=new EnumMap<>(DecodeHintType.class);
                hints.put(DecodeHintType.TRY_HARDER,Boolean.TRUE);
                Set<String> values=new LinkedHashSet<>();
                for(LuminanceSource candidate:new LuminanceSource[]{source,source.invert()}) {
                    MultiFormatReader reader=new MultiFormatReader();
                    BinaryBitmap binary=new BinaryBitmap(new HybridBinarizer(candidate));
                    try {for(Result result:new GenericMultipleBarcodeReader(reader).decodeMultiple(binary,hints)) values.add(result.getText());}
                    catch(NotFoundException ignored) {try {values.add(reader.decode(binary,hints).getText());}catch(ReaderException ignoredAgain){}}
                }
                JSArray codes=new JSArray(); for(String value:values) codes.put(value);
                JSObject result=new JSObject(); result.put("codes",codes);call.resolve(result);
            } catch(Exception e){call.reject("Barcode decode failed",e);} finally {if(bitmap!=null)bitmap.recycle();}
        });
    }
}
